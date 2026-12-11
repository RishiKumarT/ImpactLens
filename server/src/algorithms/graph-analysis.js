import { CRITICALITY_LEVELS } from '../domain/constants.js';

export class InvalidGraphError extends Error {}
export class UnknownComponentError extends Error {}

const hexObjectId = /^[0-9a-f]{24}$/i;

function normalizeId(value) {
  if (typeof value === 'string') {
    if (!value.trim()) return undefined;
    return value.length === 24 && hexObjectId.test(value) ? value.toLowerCase() : value;
  }

  if (value && typeof value === 'object' && typeof value.toHexString === 'function') {
    try {
      const hex = value.toHexString();
      if (typeof hex === 'string' && hex.length === 24 && hexObjectId.test(hex)) return hex.toLowerCase();
    } catch {
      return undefined;
    }
  }

  return undefined;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function buildGraph(components, dependencies) {
  if (!Array.isArray(components) || !Array.isArray(dependencies)) {
    throw new InvalidGraphError('Components and dependencies must be arrays.');
  }

  const componentsById = new Map();
  const forward = new Map();
  const reverse = new Map();
  const targetsBySource = new Map();

  for (const component of components) {
    if (!isRecord(component)) throw new InvalidGraphError('Invalid component record.');
    const id = normalizeId(component._id);
    if (id === undefined) throw new InvalidGraphError('Invalid component identifier.');
    if (componentsById.has(id)) throw new InvalidGraphError('Duplicate component identifier.');
    if (Object.hasOwn(component, 'criticality') && !CRITICALITY_LEVELS.includes(component.criticality)) {
      throw new InvalidGraphError('Invalid component criticality.');
    }

    componentsById.set(id, { ...component, _id: id });
    forward.set(id, []);
    reverse.set(id, []);
    targetsBySource.set(id, new Set());
  }

  for (const dependency of dependencies) {
    if (!isRecord(dependency)) throw new InvalidGraphError('Invalid dependency record.');
    const source = normalizeId(dependency.sourceComponentId);
    const target = normalizeId(dependency.targetComponentId);
    if (source === undefined || target === undefined) throw new InvalidGraphError('Invalid dependency endpoint identifier.');
    if (!componentsById.has(source) || !componentsById.has(target)) {
      throw new InvalidGraphError('Dependency endpoint is missing from the graph.');
    }
    if (source === target) throw new InvalidGraphError('Self-dependencies are invalid.');

    const targets = targetsBySource.get(source);
    if (targets.has(target)) throw new InvalidGraphError('Duplicate directed dependency.');
    targets.add(target);
    forward.get(source).push(target);
    reverse.get(target).push(source);
  }

  return { componentsById, forward, reverse };
}

function requireComponentId(graph, selectedId) {
  const id = normalizeId(selectedId);
  if (!graph.componentsById.has(id)) throw new UnknownComponentError('Selected component not found.');
  return id;
}

function recordsFor(graph, ids) {
  return ids.map((id) => graph.componentsById.get(id));
}

export function getDirectDependencies(graph, selectedId) {
  const id = requireComponentId(graph, selectedId);
  return recordsFor(graph, graph.forward.get(id));
}

export function getDirectDependents(graph, selectedId) {
  const id = requireComponentId(graph, selectedId);
  return recordsFor(graph, graph.reverse.get(id));
}

export function findCyclicGroups(graph) {
  const indices = new Map();
  const lowLinks = new Map();
  const stack = [];
  const onStack = new Set();
  const groupByMember = new Map();

  // The persisted API limits projects to 200 components, bounding recursion depth.
  function visit(id) {
    const index = indices.size;
    indices.set(id, index);
    lowLinks.set(id, index);
    stack.push(id);
    onStack.add(id);

    for (const neighbor of graph.forward.get(id)) {
      if (!indices.has(neighbor)) {
        visit(neighbor);
        lowLinks.set(id, Math.min(lowLinks.get(id), lowLinks.get(neighbor)));
      } else if (onStack.has(neighbor)) {
        lowLinks.set(id, Math.min(lowLinks.get(id), indices.get(neighbor)));
      }
    }

    if (lowLinks.get(id) !== index) return;

    const members = [];
    let member;
    do {
      member = stack.pop();
      onStack.delete(member);
      members.push(member);
    } while (member !== id);

    if (members.length > 1) {
      const orderedGroup = [];
      for (const member of members) groupByMember.set(member, orderedGroup);
    }
  }

  for (const id of graph.componentsById.keys()) {
    if (!indices.has(id)) visit(id);
  }

  // A linear pass orders each group and its members by component input order.
  const groups = [];
  for (const id of graph.componentsById.keys()) {
    const group = groupByMember.get(id);
    if (!group) continue;
    if (group.length === 0) groups.push(group);
    group.push(id);
  }
  return groups;
}

export function analyzeImpact(graph, selectedId) {
  const id = requireComponentId(graph, selectedId);
  const queue = [id];
  const visited = new Set(queue);
  const predecessors = new Map();

  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    for (const dependent of graph.reverse.get(current)) {
      if (visited.has(dependent)) continue;
      visited.add(dependent);
      predecessors.set(dependent, current);
      queue.push(dependent);
    }
  }

  const impactedIds = queue.slice(1);
  const impactedComponents = recordsFor(graph, impactedIds);
  const directCount = graph.reverse.get(id).length;
  const impactPaths = impactedIds.map((componentId) => {
    const path = [componentId];
    while (path.at(-1) !== id) path.push(predecessors.get(path.at(-1)));
    return { componentId, path: path.reverse() };
  });
  const totalComponentCount = graph.componentsById.size;
  const totalImpactedCount = impactedComponents.length;

  return {
    selectedComponent: graph.componentsById.get(id),
    totalComponentCount,
    directDependencies: recordsFor(graph, graph.forward.get(id)),
    directDependents: impactedComponents.slice(0, directCount),
    indirectDependents: impactedComponents.slice(directCount),
    impactedComponents,
    totalImpactedCount,
    blastRadiusPercentage: totalComponentCount === 1 ? 0 : totalImpactedCount / (totalComponentCount - 1) * 100,
    impactPaths,
    impactedCriticalComponents: impactedComponents.filter((component) => component.criticality === 'CRITICAL'),
    cyclicComponentGroups: findCyclicGroups(graph).filter((group) => group.some((member) => visited.has(member))),
  };
}
