import { Types } from 'mongoose';
import { MAX_COMPONENTS } from '../domain/constants.js';
import { AppError } from '../errors/app-error.js';
import { Project } from '../models/project.js';
import { capacityFilter, graphWriteConflict, readProjectGraph } from './project-graph.js';
import { requireProject } from './projects.js';

function componentNotFound() {
  return new AppError(404, 'COMPONENT_NOT_FOUND', 'Component not found in this project.');
}

export async function createComponent(projectId, { name, description, type, criticality }) {
  const _id = new Types.ObjectId();
  const project = await Project.findOneAndUpdate({
    _id: projectId,
    ...capacityFilter('components', MAX_COMPONENTS),
  }, {
    $push: { components: { _id, name, description, type, criticality } },
  }, {
    upsert: false,
    runValidators: true,
    returnDocument: 'after',
    projection: { components: { $elemMatch: { _id } } },
  }).lean();

  if (project) return project.components[0];

  // A diagnostic read can see a different state from the failed atomic write.
  const current = await readProjectGraph(projectId, { 'components._id': 1 });
  if (current.components.length >= MAX_COMPONENTS) {
    throw new AppError(409, 'COMPONENT_CAPACITY_EXCEEDED', `A project may contain at most ${MAX_COMPONENTS} components.`);
  }
  throw graphWriteConflict();
}

export async function listComponents(projectId) {
  const project = await readProjectGraph(projectId, { components: 1 });
  return project.components;
}

export async function getComponent(projectId, componentId) {
  const _id = new Types.ObjectId(componentId);
  const project = await readProjectGraph(projectId, { components: { $elemMatch: { _id } } });
  const component = project.components?.[0];
  if (!component) throw componentNotFound();
  return component;
}

export async function updateComponent(projectId, componentId, { name, description, type, criticality }) {
  const _id = new Types.ObjectId(componentId);
  const fields = { 'components.$.updatedAt': new Date() };
  for (const [field, value] of Object.entries({ name, description, type, criticality })) {
    if (value !== undefined) fields[`components.$.${field}`] = value;
  }

  const project = await Project.findOneAndUpdate({ _id: projectId, 'components._id': _id }, {
    $set: fields,
  }, {
    upsert: false,
    runValidators: true,
    returnDocument: 'after',
    projection: { components: { $elemMatch: { _id } } },
  }).lean();

  if (project) return project.components[0];
  requireProject(await Project.exists({ _id: projectId }));
  throw componentNotFound();
}

export async function deleteComponent(projectId, componentId) {
  const _id = new Types.ObjectId(componentId);
  const { matchedCount } = await Project.updateOne({ _id: projectId, 'components._id': _id }, {
    $pull: {
      components: { _id },
      dependencies: { $or: [{ sourceComponentId: _id }, { targetComponentId: _id }] },
    },
  }, { upsert: false });

  if (matchedCount) return;
  requireProject(await Project.exists({ _id: projectId }));
  throw componentNotFound();
}
