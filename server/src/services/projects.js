import { AppError } from '../errors/app-error.js';
import { Project } from '../models/project.js';

export function requireProject(project) {
  if (!project) throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
  return project;
}

export async function createProject({ name, description }) {
  const project = await Project.create({ name, description });
  return project.toObject();
}

export function listProjects() {
  return Project.aggregate([
    { $sort: { updatedAt: -1, _id: 1 } },
    {
      $project: {
        name: 1,
        description: 1,
        createdAt: 1,
        updatedAt: 1,
        componentCount: { $size: '$components' },
        dependencyCount: { $size: '$dependencies' },
      },
    },
  ]);
}

export async function getProject(id) {
  return requireProject(await Project.findById(id).lean());
}

export async function updateProject(id, { name, description }) {
  const metadata = {};
  if (name !== undefined) metadata.name = name;
  if (description !== undefined) metadata.description = description;

  const project = await Project.findByIdAndUpdate(id, { $set: metadata }, {
    returnDocument: 'after', runValidators: true, upsert: false,
  }).lean();
  return requireProject(project);
}

export async function deleteProject(id) {
  const { deletedCount } = await Project.deleteOne({ _id: id });
  requireProject(deletedCount);
}
