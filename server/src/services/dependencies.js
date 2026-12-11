import { Types } from 'mongoose';
import { MAX_DEPENDENCIES } from '../domain/constants.js';
import { AppError } from '../errors/app-error.js';
import { Project } from '../models/project.js';
import { capacityFilter, graphWriteConflict, readProjectGraph } from './project-graph.js';
import { requireProject } from './projects.js';

export async function createDependency(projectId, { sourceComponentId, targetComponentId, description }) {
  if (sourceComponentId === targetComponentId) {
    throw new AppError(400, 'SELF_DEPENDENCY', 'A component cannot depend on itself.');
  }

  const _id = new Types.ObjectId();
  const source = new Types.ObjectId(sourceComponentId);
  const target = new Types.ObjectId(targetComponentId);
  const pair = { sourceComponentId: source, targetComponentId: target };
  const project = await Project.findOneAndUpdate({
    _id: projectId,
    'components._id': { $all: [source, target] },
    dependencies: { $not: { $elemMatch: pair } },
    ...capacityFilter('dependencies', MAX_DEPENDENCIES),
  }, {
    $push: { dependencies: { _id, ...pair, description } },
  }, {
    upsert: false,
    runValidators: true,
    returnDocument: 'after',
    projection: { dependencies: { $elemMatch: { _id } } },
  }).lean();

  if (project) return project.dependencies[0];

  // The graph may have changed since the write missed. Never retry an unguarded write.
  const current = await readProjectGraph(projectId, {
    'components._id': 1, 'dependencies.sourceComponentId': 1, 'dependencies.targetComponentId': 1,
  });
  const componentIds = new Set(current.components.map((component) => String(component._id)));
  if (!componentIds.has(sourceComponentId) || !componentIds.has(targetComponentId)) {
    throw new AppError(404, 'COMPONENT_NOT_FOUND', 'Both endpoints must be components of this project.');
  }

  const duplicate = current.dependencies.some((dependency) => (
    String(dependency.sourceComponentId) === sourceComponentId
    && String(dependency.targetComponentId) === targetComponentId
  ));
  if (duplicate) {
    throw new AppError(409, 'DUPLICATE_DEPENDENCY', 'This directed dependency already exists.');
  }
  if (current.dependencies.length >= MAX_DEPENDENCIES) {
    throw new AppError(409, 'DEPENDENCY_CAPACITY_EXCEEDED', `A project may contain at most ${MAX_DEPENDENCIES} dependencies.`);
  }
  throw graphWriteConflict();
}

export async function listDependencies(projectId) {
  const project = await readProjectGraph(projectId, { dependencies: 1 });
  return project.dependencies;
}

export async function deleteDependency(projectId, dependencyId) {
  const { matchedCount } = await Project.updateOne({ _id: projectId, 'dependencies._id': dependencyId }, {
    $pull: { dependencies: { _id: dependencyId } },
  }, { upsert: false });

  if (matchedCount) return;
  requireProject(await Project.exists({ _id: projectId }));
  throw new AppError(404, 'DEPENDENCY_NOT_FOUND', 'Dependency not found in this project.');
}
