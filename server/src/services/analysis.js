import { analyzeImpact, buildGraph, findCyclicGroups, UnknownComponentError } from '../algorithms/graph-analysis.js';
import { AppError } from '../errors/app-error.js';
import { readProjectGraph } from './project-graph.js';

async function loadAnalysisGraph(projectId) {
  const { components, dependencies } = await readProjectGraph(projectId, { components: 1, dependencies: 1 });
  return { graph: buildGraph(components, dependencies), dependencies };
}

export async function getGraph(projectId) {
  const { graph, dependencies } = await loadAnalysisGraph(projectId);
  return { components: [...graph.componentsById.values()], dependencies };
}

export async function getCycles(projectId) {
  const { graph } = await loadAnalysisGraph(projectId);
  return { cyclicComponentGroups: findCyclicGroups(graph) };
}

export async function getImpact(projectId, componentId) {
  const { graph } = await loadAnalysisGraph(projectId);
  try {
    return analyzeImpact(graph, componentId);
  } catch (error) {
    if (error instanceof UnknownComponentError) {
      throw new AppError(404, 'COMPONENT_NOT_FOUND', 'Component not found in this project.');
    }
    throw error;
  }
}
