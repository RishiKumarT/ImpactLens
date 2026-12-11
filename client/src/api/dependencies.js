import { http, projectPath, unwrapResponse } from './http.js';

const collection = (projectId) => `${projectPath(projectId)}/dependencies`;

export const createDependency = (projectId, values) => http.post(collection(projectId), values).then(unwrapResponse);
export const deleteDependency = (projectId, id) => (
  http.delete(`${collection(projectId)}/${encodeURIComponent(id)}`).then(unwrapResponse)
);
