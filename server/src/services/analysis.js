import { analyzeImpact, buildGraph, findCyclicGroups, UnknownComponentError } from '../algorithms/graph-analysis.js';
import { AppError } from '../errors/app-error.js';
import { fingerprintGraph } from './graph-revision.js';
import { readProjectGraph } from './project-graph.js';

async function loadAnalysisGraph(projectId) {
  const { components, dependencies } = await readProjectGraph(projectId, { components: 1, dependencies: 1 });
  const graph = buildGraph(components, dependencies);
  const normalizedComponents = [...graph.componentsById.values()];
  return { graph, components: normalizedComponents, dependencies, graphRevision: fingerprintGraph(normalizedComponents, dependencies) };
}

export async function getGraph(projectId) {
  const { components, dependencies, graphRevision } = await loadAnalysisGraph(projectId);
  return { components, dependencies, graphRevision };
}

export async function getCycles(projectId) {
  const { graph, graphRevision } = await loadAnalysisGraph(projectId);
  return { cyclicComponentGroups: findCyclicGroups(graph), graphRevision };
}

export async function getImpact(projectId, componentId) {
  const { graph, graphRevision } = await loadAnalysisGraph(projectId);
  try {
    return { ...analyzeImpact(graph, componentId), graphRevision };
  } catch (error) {
    if (error instanceof UnknownComponentError) {
      throw new AppError(404, 'COMPONENT_NOT_FOUND', 'Component not found in this project.');
    }
    throw error;
  }
}
