import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ArchitectureResponseError, cycleMembership, formatBlastRadius, impactNodeStates, indexGraph,
  isInternalCycleEdge, matchesProjectSnapshot, pathOverlay, readCycleGroups, readCycles, readImpact, toFlowElements,
} from '../src/features/architecture/graph-model.js';
import { layoutGraph, movedNodeIds, NODE_HEIGHT, NODE_WIDTH, reciprocalCurve, routedCurve } from '../src/features/architecture/graph-layout.js';

const component = (id) => ({ _id: id, name: id, type: 'MICROSERVICE', criticality: 'HIGH' });
const edge = (source, target) => ({ _id: source + target, sourceComponentId: source, targetComponentId: target });
const graphRevision = 'a'.repeat(64);
const chain = { graphRevision, components: ['A', 'B', 'C', 'D'].map(component), dependencies: [edge('A', 'B'), edge('B', 'C')] };

test('maps persisted IDs, arrow direction and isolated components without changing the snapshot', () => {
  const { nodes, edges } = toFlowElements(indexGraph(chain));
  assert.deepEqual(nodes.map(({ id }) => id), ['A', 'B', 'C', 'D']);
  assert.deepEqual(edges.map(({ id, source, target }) => [id, source, target]), [['AB','A','B'], ['BC','B','C']]);
  assert.equal(edges[0].ariaLabel, 'A depends on B');
  assert.equal(chain.components[0].position, undefined);
  assert.equal(matchesProjectSnapshot(chain, structuredClone(chain)), true);
  assert.equal(matchesProjectSnapshot(chain, { ...chain, dependencies: [edge('B','A'), edge('B','C')] }), false);
});

test('assigns distinct lanes to reciprocal edges and preserves both endpoints', () => {
  const graph = indexGraph({ ...chain, dependencies: [edge('A', 'B'), edge('B', 'A')] });
  const { edges } = toFlowElements(graph);
  assert.deepEqual(edges.map(({ source, target, data }) => [source, target, data.reverseLane]), [['A','B',-1], ['B','A',1]]);
  const left = reciprocalCurve(100, 20, 100, 200, -1);
  const right = reciprocalCurve(100, 20, 100, 200, 1);
  assert.notEqual(left, right);
  assert.ok(left.startsWith('M 100 20') && left.endsWith('100 200'));
  assert.ok(right.startsWith('M 100 20') && right.endsWith('100 200'));
});

test('keeps a single return route beside the cards when an arrow attachment is offset', () => {
  const path = reciprocalCurve(100, 300, 100, 100, 1, { source: 12, target: 24 }, 16);
  assert.ok(path.startsWith('M 112 300') && path.endsWith('124 100'));
  const laneX = 100 + NODE_WIDTH / 2 + 16;
  assert.ok(path.includes(`L ${laneX} 86`));
  assert.ok(laneX < 100 + NODE_WIDTH / 2 + 34);
});

test('lays out a directed chain top to bottom and keeps cycles and isolated nodes disjoint', () => {
  const chainFlow = toFlowElements(indexGraph(chain));
  const [a, b, c] = layoutGraph(chainFlow.nodes, chainFlow.edges).nodes;
  assert.ok(a.position.y < b.position.y && b.position.y < c.position.y);
  const cycleFlow = toFlowElements(indexGraph({ ...chain, dependencies: [...chain.dependencies, edge('C','A'), edge('B','A')] }));
  const layout = layoutGraph(cycleFlow.nodes, cycleFlow.edges).nodes;
  assert.equal(layout.length, 4);
  for (const node of layout) {
    assert.ok(Number.isFinite(node.position.x) && Number.isFinite(node.position.y));
    for (const other of layout.filter(({ id }) => id !== node.id)) {
      assert.ok(Math.abs(node.position.x - other.position.x) >= NODE_WIDTH
        || Math.abs(node.position.y - other.position.y) >= NODE_HEIGHT);
    }
  }
});

test('spreads converging arrowheads in approach order within the target card', () => {
  const sources = Array.from({ length: 9 }, (_, i) => `source-${i}`);
  const flow = toFlowElements(indexGraph({
    graphRevision,
    components: [...sources, 'target'].map(component),
    dependencies: sources.map((id) => edge(id, 'target')),
  }));
  const { attachments, nodes } = layoutGraph(flow.nodes, flow.edges);
  const offsets = nodes.filter(({ id }) => id !== 'target')
    .sort((a, b) => a.position.x - b.position.x)
    .map(({ id: source }) => {
      const id = edge(source, 'target')._id;
      assert.equal(attachments.get(id).source, 0);
      return attachments.get(id).target;
    });
  assert.ok(offsets.every((offset, i) => Math.abs(offset) <= NODE_WIDTH / 2 - 20 && (!i || offset > offsets[i - 1])));
  assert.equal(offsets[0], -offsets.at(-1));
});

test('uses Dagre bends for undragged endpoints and falls back after dragging', () => {
  const points = [{ x: 50, y: 5 }, { x: 110, y: 70 }, { x: 110, y: 100 }, { x: 110, y: 140 }, { x: 50, y: 200 }];
  assert.match(routedCurve(points, 50, 5, 50, 200), /Q 110 100/);
  assert.equal(routedCurve(points.slice(0, 3), 50, 5, 110, 100), null);
  assert.equal(routedCurve(undefined, 70, 5, 50, 200), null);
  const original = [{ id: 'A', position: { x: 50, y: 5 } }, { id: 'B', position: { x: 50, y: 200 } }];
  const dragged = [{ id: 'A', position: { x: 70, y: 5 } }, original[1]];
  assert.deepEqual(movedNodeIds(original, dragged), new Set(['A']));
  assert.deepEqual(movedNodeIds(original, original), new Set());
});

test('assigns disjoint visual states and always preserves the selection state', () => {
  const states = impactNodeStates({ directDependents: [component('B'),component('C')], indirectDependents: [component('A'),component('B')] }, 'C');
  assert.equal(states.get('A'), 'indirect');
  assert.equal(states.get('B'), 'direct');
  assert.equal(states.get('C'), 'selected');
  assert.equal(states.has('D'), false);
});

test('highlights stored dependencies opposite propagation without choosing the reciprocal edge', () => {
  const graph = indexGraph({ ...chain, dependencies: [...chain.dependencies, edge('C','B')] });
  assert.deepEqual(pathOverlay(graph, ['C','B','A']), { nodeIds: new Set(['C','B','A']), edgeIds: new Set(['BC','AB']) });
  assert.equal(pathOverlay(graph, ['A','B','C']), null);
  assert.equal(pathOverlay(graph, ['C','unknown']), null);
});

test('marks only edges inside the same backend cycle group', () => {
  const groups = [['A','B'], ['C','D']];
  const graph = indexGraph({ ...chain, dependencies: [edge('A','B'), edge('B','A'), edge('B','C'), edge('C','D'), edge('D','C')] });
  assert.deepEqual(readCycleGroups(groups, graph), groups);
  const membership = cycleMembership(groups);
  assert.equal(isInternalCycleEdge(membership,'A','B'), true);
  assert.equal(isInternalCycleEdge(membership,'B','C'), false);
  assert.equal(isInternalCycleEdge(membership,'X','Y'), false);
  assert.throws(() => readCycleGroups([['B','Z']],graph), ArchitectureResponseError);
});

test('preserves the unrounded blast radius, formats zero, and rejects inconsistent analysis', () => {
  const report = {
    graphRevision,
    selectedComponent: component('D'), totalComponentCount: 4, totalImpactedCount: 0, blastRadiusPercentage: 0,
    directDependencies: [], directDependents: [], indirectDependents: [], impactedComponents: [],
    impactedCriticalComponents: [], impactPaths: [], cyclicComponentGroups: [],
  };
  const graph = indexGraph(chain);
  assert.equal(readImpact(report, graph, 'D'), report);
  assert.equal(formatBlastRadius(6 / 11 * 100), '54.55%');
  assert.equal(formatBlastRadius(0), '0%');
  assert.throws(() => readImpact(report, graph, 'C'), ArchitectureResponseError);
  assert.throws(() => readImpact({ ...report, totalImpactedCount: 1, directDependents: [component('D')], impactedComponents: [component('D')] }, graph, 'D'), ArchitectureResponseError);
  assert.throws(() => indexGraph({ ...chain, dependencies: [edge('A','missing')] }), ArchitectureResponseError);
});

const [a, b, c] = [
  { ...component('A'), criticality: 'CRITICAL' }, { ...component('B'), criticality: 'CRITICAL' }, component('C'),
];
const fixture = { graphRevision, components: [a, b, c], dependencies: [edge('A','B'), edge('B','C')] };
const fixtureGraph = indexGraph(fixture);
const chainReport = {
  graphRevision, selectedComponent: c, totalComponentCount: 3, totalImpactedCount: 2, blastRadiusPercentage: 100,
  directDependencies: [], directDependents: [b], indirectDependents: [a], impactedComponents: [b, a],
  impactedCriticalComponents: [b, a], cyclicComponentGroups: [],
  impactPaths: [{ componentId: 'B', path: ['C','B'] }, { componentId: 'A', path: ['C','B','A'] }],
};

test('accepts an internally consistent chain analysis on the matching revision', () => {
  assert.equal(readImpact(chainReport, fixtureGraph, 'C'), chainReport);
  assert.deepEqual(readCycles({ graphRevision, cyclicComponentGroups: [] }, fixtureGraph), []);
});

test('rejects the reproduced impact response with conflicting blast radius, critical counts and paths', () => {
  const contradictory = {
    ...chainReport, blastRadiusPercentage: 0,
    impactedCriticalComponents: [], impactPaths: [{ componentId: 'A', path: ['C','A'] }],
  };
  assert.throws(() => readImpact(contradictory, fixtureGraph, 'C'), ArchitectureResponseError);
});

test('rejects an extra critical record for a valid but unaffected component', () => {
  const isolated = { ...component('Isolated'), criticality: 'CRITICAL' };
  const graph = indexGraph({ ...fixture, components: [...fixture.components, isolated] });
  const valid = { ...chainReport, totalComponentCount: 4, blastRadiusPercentage: 2 / 3 * 100 };
  assert.equal(readImpact(valid, graph, 'C'), valid);
  assert.throws(() => readImpact({ ...valid, impactedCriticalComponents: [b, a, isolated] }, graph, 'C'), /Impact classification/);
});
for (const [reason, change] of [
  ['contradictory blast radius alone', { blastRadiusPercentage: 0 }],
  ['missing critical impacted components', { impactedCriticalComponents: [b] }],
  ['duplicate critical records', { impactedCriticalComponents: [b, b] }],
  ['extra impacted component', { impactedComponents: [b, a, c] }],
  ['duplicate impacted component', { impactedComponents: [b, b] }],
  ['selected component in impact', { indirectDependents: [c], impactedComponents: [b, c] }],
  ['unknown component', { indirectDependents: [component('Unknown')] }],
  ['impact count mismatch', { totalImpactedCount: 1 }],
  ['graph count mismatch', { totalComponentCount: 4 }],
  ['overlapping direct and indirect categories', { indirectDependents: [b] }],
  ['missing path', { impactPaths: [chainReport.impactPaths[0]] }],
  ['duplicate path record', { impactPaths: [chainReport.impactPaths[0], chainReport.impactPaths[0]] }],
  ['path starting at the wrong component', { impactPaths: [chainReport.impactPaths[0], { componentId: 'A', path: ['B','C','A'] }] }],
  ['path ending at the wrong component', { impactPaths: [chainReport.impactPaths[0], { componentId: 'A', path: ['C','B','C'] }] }],
  ['path hop without a stored relationship', { impactPaths: [chainReport.impactPaths[0], { componentId: 'A', path: ['C','A','B','A'] }] }],
  ['incorrect direct dependencies', { directDependencies: [a] }],
  ['incorrect direct dependents', { directDependents: [a], indirectDependents: [b] }],
]) {
  test(`rejects ${reason}`, () => {
    assert.throws(() => readImpact({ ...chainReport, ...change }, fixtureGraph, 'C'), ArchitectureResponseError);
  });
}

test('rejects an invalid stored hop even with valid path length and distinct component IDs', () => {
  const { dependencies, components } = fixture;
  const d = component('D');
  const graph = indexGraph({ ...fixture, components: [...components, d], dependencies: [...dependencies, edge('D','C')] });
  const report = {
    ...chainReport, totalComponentCount: 4, totalImpactedCount: 3, directDependents: [b,d], impactedComponents: [b,d,a],
    impactPaths: [chainReport.impactPaths[0], { componentId: 'D', path: ['C','D'] }, { componentId: 'A', path: ['C','D','A'] }],
  };
  assert.throws(() => readImpact(report, graph, 'C'), /Impact paths/);
});

test('rejects a longer valid route to a direct dependent and a path with repeated nodes', () => {
  const directGraph = indexGraph({ ...fixture, dependencies: [...fixture.dependencies, edge('A','C'), edge('B','A')] });
  const incorrect = {
    ...chainReport, directDependents: [b,a], indirectDependents: [],
    impactPaths: [{ componentId: 'B', path: ['C','A','B'] }, { componentId: 'A', path: ['C','A'] }],
  };
  assert.throws(() => readImpact(incorrect, directGraph, 'C'), /Impact paths/);
  const reciprocal = indexGraph({ ...fixture, dependencies: [...fixture.dependencies, edge('C','B')] });
  const repeated = { ...chainReport, directDependencies: [b],
    impactPaths: [chainReport.impactPaths[0], { componentId: 'A', path: ['C','B','C','B','A'] }] };
  assert.throws(() => readImpact(repeated, reciprocal, 'C'), /Impact paths/);
});

test('accepts singleton zero impact and rejects a nonzero singleton percentage', () => {
  const graph = indexGraph({ graphRevision, components: [c], dependencies: [] });
  const report = {
    ...chainReport, totalComponentCount: 1, totalImpactedCount: 0, blastRadiusPercentage: 0,
    directDependents: [], indirectDependents: [], impactedComponents: [], impactedCriticalComponents: [], impactPaths: [],
  };
  assert.equal(readImpact(report, graph, 'C'), report);
  assert.throws(() => readImpact({ ...report, blastRadiusPercentage: 5 }, graph, 'C'), /Impact metrics/);
});

test('rejects the reproduced false cycle and other groups without necessary internal relationships', () => {
  assert.throws(() => readCycleGroups([['A','B']], fixtureGraph), /Cycle results/);
  const graph = indexGraph({ ...fixture, dependencies: [...fixture.dependencies, edge('B','A')] });
  assert.deepEqual(readCycleGroups([['A','B']], graph), [['A','B']]);
  for (const groups of [[['A','B','B']], [['A','B'],['B','A']], [['A','B','C']]]) {
    assert.throws(() => readCycleGroups(groups, graph), /Cycle results/);
  }
});

test('rejects an impact-relevant group that is valid but unrelated to the selection and impact', () => {
  const graph = indexGraph({ ...fixture, dependencies: [edge('A','B'),edge('B','A')] });
  const report = {
    ...chainReport, totalImpactedCount: 0, blastRadiusPercentage: 0, cyclicComponentGroups: [['A','B']],
    directDependents: [], indirectDependents: [], impactedComponents: [], impactedCriticalComponents: [], impactPaths: [],
  };
  assert.deepEqual(readCycles({ graphRevision, cyclicComponentGroups: [['A','B']] }, graph), [['A','B']]);
  assert.throws(() => readImpact(report, graph, 'C'), /Cycle results/);
});

test('rejects missing or mismatched revisions before accepting cycle or impact results', () => {
  const other = 'b'.repeat(64);
  assert.throws(() => readCycles({ graphRevision: other, cyclicComponentGroups: [] }, fixtureGraph), /different graph revision/);
  assert.throws(() => readImpact({ ...chainReport, graphRevision: other }, fixtureGraph, 'C'), /different graph revision/);
  assert.throws(() => indexGraph({ ...fixture, graphRevision: undefined }), ArchitectureResponseError);
});
