export class ArchitectureResponseError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

const edgeKey = (source, target) => JSON.stringify([source, target]);
const identifier = (value) => typeof value === 'string' && value.length > 0;

export function indexGraph(graph) {
  if (!Array.isArray(graph?.components) || !Array.isArray(graph?.dependencies)
    || typeof graph.graphRevision !== 'string' || !/^[0-9a-f]{64}$/.test(graph.graphRevision)) {
    throw new ArchitectureResponseError('The API returned an invalid graph. Try refreshing the architecture.');
  }
  const components = new Map();
  const incoming = new Map();
  const outgoing = new Map();
  for (const component of graph.components) {
    if (!identifier(component?._id) || !identifier(component.name) || components.has(component._id)) {
      throw new ArchitectureResponseError('The graph contains an invalid component. Try refreshing the architecture.');
    }
    components.set(component._id, component);
    incoming.set(component._id, new Set());
    outgoing.set(component._id, new Set());
  }
  const dependencies = new Map();
  const edgeIds = new Map();
  for (const dependency of graph.dependencies) {
    const { _id, sourceComponentId, targetComponentId } = dependency ?? {};
    const key = edgeKey(sourceComponentId, targetComponentId);
    if (!identifier(_id) || !components.has(sourceComponentId) || !components.has(targetComponentId)
      || sourceComponentId === targetComponentId || dependencies.has(_id) || edgeIds.has(key)) {
      throw new ArchitectureResponseError('The graph contains an invalid relationship. Try refreshing the architecture.');
    }
    dependencies.set(_id, dependency);
    edgeIds.set(key, _id);
    incoming.get(targetComponentId).add(sourceComponentId);
    outgoing.get(sourceComponentId).add(targetComponentId);
  }
  const topologyKey = JSON.stringify([[...components.keys()], [...edgeIds]]);
  return { components, dependencies, edgeIds, incoming, outgoing, graphRevision: graph.graphRevision, topologyKey };
}

export function matchesProjectSnapshot(project, graph) {
  return project.components.length === graph.components.length
    && project.dependencies.length === graph.dependencies.length
    && project.components.every((component, i) => sameComponent(component, graph.components[i]))
    && project.dependencies.every((dependency, i) => {
      const edge = graph.dependencies[i];
      return ['_id', 'sourceComponentId', 'targetComponentId', 'description', 'createdAt', 'updatedAt']
        .every((field) => edge[field] === dependency[field]);
    });
}

function sameComponent(a, b) {
  return a && b && ['_id', 'name', 'type', 'criticality', 'description', 'createdAt', 'updatedAt'].every((field) => a[field] === b[field]);
}

export function toFlowElements(graph) {
  return {
    nodes: [...graph.components.values()].map((component) => ({
      id: component._id, type: 'architecture', data: { component },
      ariaLabel: `Analyze ${component.name}`, position: { x: 0, y: 0 },
    })),
    edges: [...graph.dependencies.values()].map(({ _id, sourceComponentId, targetComponentId }) => ({
      id: _id, source: sourceComponentId, target: targetComponentId, type: 'dependency',
      ariaLabel: `${graph.components.get(sourceComponentId).name} depends on ${graph.components.get(targetComponentId).name}`,
      data: { reverseLane: graph.edgeIds.has(edgeKey(targetComponentId, sourceComponentId))
        ? (sourceComponentId < targetComponentId ? -1 : 1) : 0 },
    })),
  };
}

export function impactNodeStates(report, selectedId) {
  const states = new Map();
  for (const { _id } of report?.indirectDependents ?? []) states.set(_id, 'indirect');
  for (const { _id } of report?.directDependents ?? []) states.set(_id, 'direct');
  if (selectedId) states.set(selectedId, 'selected');
  return states;
}

export function pathOverlay(graph, path) {
  if (!Array.isArray(path) || path.length < 2) return null;
  const nodeIds = new Set(path);
  if (nodeIds.size !== path.length || [...nodeIds].some((id) => !graph.components.has(id))) return null;
  const edgeIds = new Set();
  for (let index = 1; index < path.length; index += 1) {
    const id = graph.edgeIds.get(edgeKey(path[index], path[index - 1]));
    if (!id) return null;
    edgeIds.add(id);
  }
  return { nodeIds, edgeIds };
}

export function cycleMembership(groups) {
  const membership = new Map();
  groups.forEach((group, index) => group.forEach((id) => membership.set(id, index)));
  return membership;
}

export function isInternalCycleEdge(membership, source, target) {
  return membership.has(source) && membership.get(source) === membership.get(target);
}

function requireRevision(data, graph) {
  if (data?.graphRevision !== graph.graphRevision) {
    throw new ArchitectureResponseError('The server returned a different graph revision.', 'GRAPH_REVISION_MISMATCH');
  }
}

function cycleError() {
  return new ArchitectureResponseError('Cycle results do not match this graph. Refresh the architecture and try again.');
}

export function readCycleGroups(groups, graph, relevantIds) {
  if (!Array.isArray(groups)) throw cycleError();
  const seen = new Set();
  for (const group of groups) {
    if (!Array.isArray(group) || group.length < 2) throw cycleError();
    const members = new Set(group);
    if (members.size !== group.length || (relevantIds && !group.some((id) => relevantIds.has(id)))) throw cycleError();
    // Internal neighbors are a necessary condition. The backend establishes strong connectivity.
    for (const id of group) {
      if (seen.has(id) || !graph.components.has(id)
        || ![...graph.incoming.get(id)].some((neighbor) => members.has(neighbor))
        || ![...graph.outgoing.get(id)].some((neighbor) => members.has(neighbor))) throw cycleError();
      seen.add(id);
    }
  }
  return groups;
}

export function readCycles(data, graph) {
  requireRevision(data, graph);
  return readCycleGroups(data.cyclicComponentGroups, graph);
}

function matchesIds(records, expected) {
  return records.length === expected.size && new Set(records.map(({ _id }) => _id)).size === expected.size
    && records.every(({ _id }) => expected.has(_id));
}

function impactError(kind) {
  return new ArchitectureResponseError(`Impact ${kind} do not match this graph. Refresh the architecture and try again.`);
}

export function readImpact(data, graph, selectedId) {
  requireRevision(data, graph);
  const fields = ['directDependencies', 'directDependents', 'indirectDependents', 'impactedComponents', 'impactedCriticalComponents'];
  if (data?.selectedComponent?._id !== selectedId || !sameComponent(data.selectedComponent, graph.components.get(selectedId))
    || data.totalComponentCount !== graph.components.size || !Number.isInteger(data.totalImpactedCount)
    || data.totalImpactedCount < 0 || data.totalImpactedCount >= data.totalComponentCount
    || !Number.isFinite(data.blastRadiusPercentage) || data.blastRadiusPercentage < 0 || data.blastRadiusPercentage > 100
    || fields.some((field) => !Array.isArray(data[field]) || data[field].some((item) => !sameComponent(item, graph.components.get(item?._id))))) {
    throw impactError('results');
  }
  const directIds = graph.incoming.get(selectedId);
  const categories = [...data.directDependents, ...data.indirectDependents];
  const dependents = new Set(categories.map(({ _id }) => _id));
  const criticalIds = new Set([...dependents].filter((id) => graph.components.get(id).criticality === 'CRITICAL'));
  if (!matchesIds(data.directDependencies, graph.outgoing.get(selectedId)) || !matchesIds(data.directDependents, directIds)
    || dependents.has(selectedId) || dependents.size !== categories.length || dependents.size !== data.totalImpactedCount
    || !matchesIds(data.impactedComponents, dependents) || !matchesIds(data.impactedCriticalComponents, criticalIds)) {
    throw impactError('classifications');
  }

  const otherComponents = graph.components.size - 1;
  const expectedRadius = otherComponents ? dependents.size / otherComponents * 100 : 0;
  if (Math.abs(data.blastRadiusPercentage - expectedRadius) > 1e-9) throw impactError('metrics');

  if (!Array.isArray(data.impactPaths) || data.impactPaths.length !== dependents.size) throw impactError('paths');
  const pathTargets = new Set();
  for (const entry of data.impactPaths) {
    const { componentId, path } = entry ?? {};
    if (!dependents.has(componentId) || pathTargets.has(componentId) || !Array.isArray(path)
      || path[0] !== selectedId || path.at(-1) !== componentId
      || (directIds.has(componentId) ? path.length !== 2 : path.length < 3)
      || !pathOverlay(graph, path) || path.slice(1).some((id) => !dependents.has(id))) throw impactError('paths');
    pathTargets.add(componentId);
  }
  readCycleGroups(data.cyclicComponentGroups, graph, new Set([selectedId, ...dependents]));
  return data;
}

const percentage = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
export const formatBlastRadius = (value) => `${percentage.format(value)}%`;
