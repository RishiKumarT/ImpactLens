import { http, projectPath, unwrapResponse } from './http.js';

const collection = (projectId) => `${projectPath(projectId)}/components`;
const member = (projectId, componentId) => `${collection(projectId)}/${encodeURIComponent(componentId)}`;

export const createComponent = (projectId, values) => http.post(collection(projectId), values).then(unwrapResponse);
export const updateComponent = (projectId, id, values) => http.patch(member(projectId, id), values).then(unwrapResponse);
export const deleteComponent = (projectId, id) => http.delete(member(projectId, id)).then(unwrapResponse);
