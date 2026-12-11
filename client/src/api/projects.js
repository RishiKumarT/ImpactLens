import { http, projectPath, unwrapResponse } from './http.js';

export const listProjects = (signal) => http.get('/api/projects', { signal }).then(unwrapResponse);
export const getProject = (id, signal) => http.get(projectPath(id), { signal }).then(unwrapResponse);
export const createProject = (values) => http.post('/api/projects', values).then(unwrapResponse);
export const updateProject = (id, values) => http.patch(projectPath(id), values).then(unwrapResponse);
export const deleteProject = (id) => http.delete(projectPath(id)).then(unwrapResponse);
