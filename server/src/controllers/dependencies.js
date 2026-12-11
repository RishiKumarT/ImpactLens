import * as dependencies from '../services/dependencies.js';

export async function createDependency(_request, response) {
  const { projectId } = response.locals.params;
  const dependency = await dependencies.createDependency(projectId, response.locals.body);
  response.location(`/api/projects/${projectId}/dependencies/${dependency._id}`)
    .status(201).json({ data: dependency });
}

export async function listDependencies(_request, response) {
  const { projectId } = response.locals.params;
  response.json({ data: await dependencies.listDependencies(projectId) });
}

export async function deleteDependency(_request, response) {
  const { projectId, dependencyId } = response.locals.params;
  await dependencies.deleteDependency(projectId, dependencyId);
  response.status(204).end();
}
