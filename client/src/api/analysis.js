import { http, projectPath, unwrapResponse } from './http.js';

export const getGraph = (projectId, signal) => http.get(`${projectPath(projectId)}/graph`, { signal }).then(unwrapResponse);
export const getCycles = (projectId, signal) => http.get(`${projectPath(projectId)}/analysis/cycles`, { signal }).then(unwrapResponse);
export const getImpact = (projectId, componentId, signal) => (
  http.get(`${projectPath(projectId)}/analysis/impact/${encodeURIComponent(componentId)}`, { signal }).then(unwrapResponse)
);
