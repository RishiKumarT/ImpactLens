import { AppError } from '../errors/app-error.js';
import { Project } from '../models/project.js';
import { requireProject } from './projects.js';

export async function readProjectGraph(projectId, projection) {
  return requireProject(await Project.findById(projectId, projection).lean());
}

export function capacityFilter(arrayField, limit) {
  return { $expr: { $lt: [{ $size: `$${arrayField}` }, limit] } };
}

export function graphWriteConflict() {
  return new AppError(409, 'GRAPH_WRITE_CONFLICT', 'The graph changed. Refresh it and retry.');
}
