import * as components from '../services/components.js';

export async function createComponent(_request, response) {
  const { projectId } = response.locals.params;
  const component = await components.createComponent(projectId, response.locals.body);
  response.location(`/api/projects/${projectId}/components/${component._id}`)
    .status(201).json({ data: component });
}

export async function listComponents(_request, response) {
  const { projectId } = response.locals.params;
  response.json({ data: await components.listComponents(projectId) });
}

export async function getComponent(_request, response) {
  const { projectId, componentId } = response.locals.params;
  response.json({ data: await components.getComponent(projectId, componentId) });
}

export async function updateComponent(_request, response) {
  const { projectId, componentId } = response.locals.params;
  const component = await components.updateComponent(projectId, componentId, response.locals.body);
  response.json({ data: component });
}

export async function deleteComponent(_request, response) {
  const { projectId, componentId } = response.locals.params;
  await components.deleteComponent(projectId, componentId);
  response.status(204).end();
}
