import * as analysis from '../services/analysis.js';

export async function getGraph(_request, response) {
  const { projectId } = response.locals.params;
  response.json({ data: await analysis.getGraph(projectId) });
}

export async function getCycles(_request, response) {
  const { projectId } = response.locals.params;
  response.json({ data: await analysis.getCycles(projectId) });
}

export async function getImpact(_request, response) {
  const { projectId, componentId } = response.locals.params;
  response.json({ data: await analysis.getImpact(projectId, componentId) });
}
