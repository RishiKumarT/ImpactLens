import * as projects from '../services/projects.js';

export async function createProject(_request, response) {
  const project = await projects.createProject(response.locals.body);
  response.location(`/api/projects/${project._id}`).status(201).json({ data: project });
}

export async function listProjects(_request, response) {
  response.json({ data: await projects.listProjects() });
}

export async function getProject(_request, response) {
  response.json({ data: await projects.getProject(response.locals.params.projectId) });
}

export async function updateProject(_request, response) {
  const project = await projects.updateProject(response.locals.params.projectId, response.locals.body);
  response.json({ data: project });
}

export async function deleteProject(_request, response) {
  await projects.deleteProject(response.locals.params.projectId);
  response.status(204).end();
}
