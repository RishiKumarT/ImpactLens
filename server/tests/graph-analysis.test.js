import { describe, expect, it } from 'vitest';
import {
  analyzeImpact, buildGraph, findCyclicGroups, getDirectDependencies, getDirectDependents,
  InvalidGraphError, UnknownComponentError,
} from '../src/algorithms/graph-analysis.js';

const node = (_id) => ({ _id });
const edge = (sourceComponentId, targetComponentId) => ({ sourceComponentId, targetComponentId });
const graphOf = (ids, pairs) => buildGraph(ids.map(node), pairs.map(([source, target]) => edge(source, target)));
const ids = (components) => components.map(({ _id }) => _id);

it('analyzes a 200-component, 2000-dependency strongly connected ring', () => {
  const components = Array.from({ length: 200 }, (_, i) => `C${i}`);
  const pairs = components.flatMap((source, i) => Array.from({ length: 10 }, (_, step) => [source, components[(i + step + 1) % components.length]]));
  const storedPairs = new Set(pairs.map(([from, to]) => `${from}:${to}`));
  expect(pairs).toHaveLength(2000);
  expect(storedPairs.size).toBe(2000);
  const graph = graphOf(components, pairs);
  expect(findCyclicGroups(graph)).toEqual([components]);
  const report = analyzeImpact(graph, 'C0');
  expect(report.cyclicComponentGroups).toEqual([components]);
  expect(report.totalImpactedCount).toBe(199);
  expect(report.blastRadiusPercentage).toBe(100);
  expect(ids(report.directDependents)).toEqual(components.slice(190));
  expect(ids(report.indirectDependents)).toHaveLength(189);
  expect(new Set(ids(report.indirectDependents))).toEqual(new Set(components.slice(1, 190)));
  expect(report.impactPaths).toHaveLength(199);
  expect(new Set(report.impactPaths.map(({ componentId }) => componentId))).toEqual(new Set(components.slice(1)));
  for (const { componentId, path } of report.impactPaths) {
    expect(path[0]).toBe('C0');
    expect(path.at(-1)).toBe(componentId);
    expect(path.slice(1).every((id, i) => storedPairs.has(`${id}:${path[i]}`))).toBe(true);
  }
  expect(ids(report.impactedComponents)).toHaveLength(199);
  expect(new Set(ids(report.impactedComponents))).toEqual(new Set(components.slice(1)));
  // In reverse, C1 is 199 steps around the ring. Nineteen hops cover at most 190,
  // while nineteen steps of 10 and one of 9 reach it in twenty hops.
  expect(report.impactPaths.find(({ componentId }) => componentId === 'C1').path).toHaveLength(21);
});

describe('graph construction and direct relationships', () => {
  it('builds an empty graph and distinguishes an unknown selection from invalid graph data', () => {
    const graph = buildGraph([], []);
    expect(graph).toEqual({ componentsById: new Map(), forward: new Map(), reverse: new Map() });
    expect(findCyclicGroups(graph)).toEqual([]);
    expect(() => analyzeImpact(graph, 'missing')).toThrow(UnknownComponentError);
  });

  it('retains isolated nodes and traverses directed edges in dependency input order', () => {
    const graph = graphOf(['A', 'B', 'C', 'D', 'E'], [['A', 'C'], ['B', 'A'], ['A', 'D'], ['C', 'A']]);
    expect(ids(getDirectDependencies(graph, 'A'))).toEqual(['C', 'D']);
    expect(ids(getDirectDependents(graph, 'A'))).toEqual(['B', 'C']);
    expect(getDirectDependencies(graph, 'E')).toEqual([]);
    expect(getDirectDependents(graph, 'E')).toEqual([]);
    expect(() => getDirectDependencies(graph, 'a')).toThrow(UnknownComponentError);
    expect(() => getDirectDependents(graph, null)).toThrow(UnknownComponentError);
  });

  it('normalizes ObjectId-like values and hex strings while preserving fixture ID case', () => {
    const upper = '507F1F77BCF86CD799439011';
    const lower = upper.toLowerCase();
    const objectId = { toHexString: () => upper };
    const graph = buildGraph([node(objectId), node('Node'), node('node')], [edge('Node', upper), edge(objectId, 'node')]);
    expect([...graph.componentsById.keys()]).toEqual([lower, 'Node', 'node']);
    expect(ids(getDirectDependencies(graph, upper))).toEqual(['node']);
    expect(ids(getDirectDependents(graph, objectId))).toEqual(['Node']);
    expect(analyzeImpact(graph, upper).selectedComponent).toEqual(node(lower));
  });

  it.each([
    ['non-array input', {}, []],
    ['non-array dependencies', [], null],
    ['non-record component', [null], []],
    ['array component', [[]], []],
    ['missing component ID', [{}], []],
    ['blank component ID', [node('  ')], []],
    ['numeric component ID', [node(1)], []],
    ['invalid ObjectId-like value', [node({ toHexString: () => 'not hex' })], []],
    ['throwing ObjectId-like value', [node({ toHexString() { throw new Error('Invalid object'); } })], []],
    ['duplicate normalized IDs', [node('507F1F77BCF86CD799439011'), node('507f1f77bcf86cd799439011')], []],
    ['non-record dependency', [node('A')], [null]],
    ['incomplete edge', [node('A')], [{ sourceComponentId: 'A' }]],
    ['missing endpoint', [node('A')], [edge('A', 'B')]],
    ['self-loop', [node('A')], [edge('A', 'A')]],
    ['duplicate edge', [node('A'), node('B')], [edge('A', 'B'), edge('A', 'B')]],
    ['invalid criticality', [{ _id: 'A', criticality: null }], []],
    ['unknown criticality', [{ _id: 'A', criticality: 'EMERGENCY' }], []],
  ])('rejects %s', (_label, components, dependencies) => {
    expect(() => buildGraph(components, dependencies)).toThrow(InvalidGraphError);
  });

  it('does not modify frozen component and dependency inputs', () => {
    const hex = '507F1F77BCF86CD799439011';
    const components = Object.freeze([Object.freeze({ _id: hex, name: 'API' }), Object.freeze(node('Database'))]);
    const dependencies = Object.freeze([Object.freeze(edge(hex, 'Database'))]);
    const graph = buildGraph(components, dependencies);
    analyzeImpact(graph, 'Database');
    expect(graph.componentsById.get(hex.toLowerCase())).not.toBe(components[0]);
    expect(components).toEqual([{ _id: hex, name: 'API' }, node('Database')]);
    expect(dependencies).toEqual([edge(hex, 'Database')]);
  });
});

describe('impact', () => {
  it('returns the full empty-impact contract for a singleton', () => {
    expect(analyzeImpact(graphOf(['A'], []), 'A')).toEqual({
      selectedComponent: node('A'), totalComponentCount: 1,
      directDependencies: [], directDependents: [], indirectDependents: [], impactedComponents: [],
      totalImpactedCount: 0, blastRadiusPercentage: 0, impactPaths: [],
      impactedCriticalComponents: [], cyclicComponentGroups: [],
    });
  });

  it('reports zero impact for an isolated selection in a larger graph', () => {
    const graph = graphOf(['A', 'B', 'C'], [['A', 'B']]);
    expect(analyzeImpact(graph, 'C')).toMatchObject({ totalComponentCount: 3, totalImpactedCount: 0, blastRadiusPercentage: 0 });
  });

  it('analyzes the approved chain and includes the disconnected component in the denominator', () => {
    const graph = graphOf(['A', 'B', 'C', 'D'], [['A', 'B'], ['B', 'C']]);
    expect(analyzeImpact(graph, 'C')).toEqual({
      selectedComponent: node('C'), totalComponentCount: 4,
      directDependencies: [], directDependents: [node('B')], indirectDependents: [node('A')],
      impactedComponents: [node('B'), node('A')], totalImpactedCount: 2, blastRadiusPercentage: 2 / 3 * 100,
      impactPaths: [{ componentId: 'B', path: ['C', 'B'] }, { componentId: 'A', path: ['C', 'B', 'A'] }],
      impactedCriticalComponents: [], cyclicComponentGroups: [],
    });
  });

  it('uses dependency input order to break shortest-path ties in a diamond', () => {
    const components = ['Top', 'Left', 'Right', 'Base'];
    const leftFirst = graphOf(components, [['Top', 'Right'], ['Left', 'Base'], ['Top', 'Left'], ['Right', 'Base']]);
    const rightFirst = graphOf(components, [['Right', 'Base'], ['Top', 'Left'], ['Left', 'Base'], ['Top', 'Right']]);
    const left = analyzeImpact(leftFirst, 'Base');
    expect(ids(left.directDependents)).toEqual(['Left', 'Right']);
    expect(ids(left.indirectDependents)).toEqual(['Top']);
    expect(left.blastRadiusPercentage).toBe(100);
    expect(left.impactPaths).toEqual([
      { componentId: 'Left', path: ['Base', 'Left'] },
      { componentId: 'Right', path: ['Base', 'Right'] },
      { componentId: 'Top', path: ['Base', 'Left', 'Top'] },
    ]);
    expect(analyzeImpact(rightFirst, 'Base').impactPaths[2]).toEqual({ componentId: 'Top', path: ['Base', 'Right', 'Top'] });
  });

  it('prioritizes direct impact and finds only impacted critical components in BFS order', () => {
    const graph = buildGraph([
      { _id: 'Base', criticality: 'CRITICAL' }, { _id: 'Bridge', criticality: 'HIGH' },
      { _id: 'Direct', criticality: 'CRITICAL' }, { _id: 'Indirect', criticality: 'CRITICAL' },
      { _id: 'Other', criticality: 'CRITICAL' },
    ], [edge('Bridge', 'Base'), edge('Direct', 'Bridge'), edge('Direct', 'Base'), edge('Indirect', 'Direct')]);
    const report = analyzeImpact(graph, 'Base');
    expect(ids(report.directDependents)).toEqual(['Bridge', 'Direct']);
    expect(ids(report.indirectDependents)).toEqual(['Indirect']);
    expect(ids(report.impactedComponents)).toEqual(['Bridge', 'Direct', 'Indirect']);
    expect(ids(report.impactedCriticalComponents)).toEqual(['Direct', 'Indirect']);
    expect(report.impactPaths).toEqual([
      { componentId: 'Bridge', path: ['Base', 'Bridge'] },
      { componentId: 'Direct', path: ['Base', 'Direct'] },
      { componentId: 'Indirect', path: ['Base', 'Direct', 'Indirect'] },
    ]);
    expect(report.blastRadiusPercentage).toBe(75);
  });

  it('traverses a chain at the persisted component limit', () => {
    const components = Array.from({ length: 200 }, (_, index) => `C${index}`);
    const graph = graphOf(components, components.slice(1).map((id, index) => [id, components[index]]));
    const report = analyzeImpact(graph, 'C0');
    expect(report.totalImpactedCount).toBe(199);
    expect(report.impactPaths.at(-1)).toEqual({ componentId: 'C199', path: components });
    expect(report.cyclicComponentGroups).toEqual([]);
  });
});

describe('cyclic strongly connected groups', () => {
  it('reports a two-node cycle without counting the selected node as impacted', () => {
    const graph = graphOf(['B', 'A'], [['A', 'B'], ['B', 'A']]);
    expect(findCyclicGroups(graph)).toEqual([['B', 'A']]);
    const report = analyzeImpact(graph, 'A');
    expect(ids(report.directDependencies)).toEqual(['B']);
    expect(ids(report.directDependents)).toEqual(['B']);
    expect(ids(report.impactedComponents)).toEqual(['B']);
    expect(report.indirectDependents).toEqual([]);
    expect(report.impactPaths).toEqual([{ componentId: 'B', path: ['A', 'B'] }]);
    expect(report.blastRadiusPercentage).toBe(100);
    expect(report.cyclicComponentGroups).toEqual([['B', 'A']]);
  });

  it('reports separate SCCs in component order and excludes acyclic neighbors and irrelevant groups', () => {
    const graph = graphOf(['Y', 'C', 'A', 'Z', 'Outside', 'X', 'B', 'Sink', 'Upstream'], [
      ['A', 'B'], ['B', 'C'], ['C', 'A'], ['A', 'Sink'], ['Upstream', 'A'],
      ['X', 'Y'], ['Y', 'X'], ['Y', 'Z'], ['Z', 'Y'], ['X', 'Outside'], ['Y', 'A'],
    ]);
    expect(findCyclicGroups(graph)).toEqual([['Y', 'Z', 'X'], ['C', 'A', 'B']]);
    expect(analyzeImpact(graph, 'Outside').cyclicComponentGroups).toEqual([['Y', 'Z', 'X']]);
    expect(analyzeImpact(graph, 'A').cyclicComponentGroups).toEqual([['Y', 'Z', 'X'], ['C', 'A', 'B']]);
    expect(analyzeImpact(graph, 'X').cyclicComponentGroups).toEqual([['Y', 'Z', 'X']]);
    expect(analyzeImpact(graph, 'Upstream').cyclicComponentGroups).toEqual([]);
  });
});
