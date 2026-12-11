import { describe, expect, it } from 'vitest';
import { analyzeImpact, buildGraph, findCyclicGroups } from '../src/algorithms/graph-analysis.js';
import { demoFixtures } from '../src/demo/fixtures.js';
import { buildDemoProject } from '../src/demo/seed.js';

const names = (records) => records.map(({ name }) => name);
const meshCycles = [['Service A', 'Service B', 'Service C'], ['Service D', 'Service E']];

const expected = [
  {
    components: ['Web Frontend:FRONTEND:HIGH', 'API Gateway:API_GATEWAY:CRITICAL',
      'Authentication Service:MICROSERVICE:CRITICAL', 'Order Service:MICROSERVICE:HIGH',
      'Payment Service:MICROSERVICE:CRITICAL', 'Inventory Service:MICROSERVICE:HIGH',
      'Notification Service:MICROSERVICE:MEDIUM', 'PostgreSQL:DATABASE:CRITICAL', 'Redis:CACHE:HIGH',
      'RabbitMQ:MESSAGE_QUEUE:HIGH', 'Stripe API:EXTERNAL_API:CRITICAL', 'Analytics Service:MICROSERVICE:LOW'],
    arrows: [{ from: 'Web Frontend', to: ['API Gateway'] },
      { from: 'API Gateway', to: ['Authentication Service', 'Order Service', 'Payment Service', 'Inventory Service'] },
      { from: 'Authentication Service', to: ['PostgreSQL', 'Redis'] },
      { from: 'Order Service', to: ['PostgreSQL', 'Inventory Service', 'Payment Service', 'RabbitMQ'] },
      { from: 'Payment Service', to: ['Stripe API', 'PostgreSQL'] },
      { from: 'Inventory Service', to: ['PostgreSQL', 'Redis'] }, { from: 'Notification Service', to: ['RabbitMQ'] }],
    cycles: [],
    reports: [
      { selected: 'PostgreSQL', direct: ['Authentication Service', 'Order Service', 'Payment Service', 'Inventory Service'],
        indirect: ['API Gateway', 'Web Frontend'], critical: ['Authentication Service', 'Payment Service', 'API Gateway'],
        percentage: 6 / 11 * 100, cycles: [], path: ['PostgreSQL', 'Authentication Service', 'API Gateway', 'Web Frontend'] },
      { selected: 'Analytics Service', direct: [], indirect: [], critical: [], percentage: 0, cycles: [] },
    ],
  },
  {
    components: ['API Gateway:API_GATEWAY:CRITICAL', 'Service A:MICROSERVICE:HIGH', 'Service B:MICROSERVICE:CRITICAL',
      'Service C:MICROSERVICE:MEDIUM', 'Service D:MICROSERVICE:HIGH', 'Service E:MICROSERVICE:CRITICAL',
      'Shared Database:DATABASE:CRITICAL', 'Analytics Service:MICROSERVICE:LOW'],
    arrows: [{ from: 'API Gateway', to: ['Service A', 'Service D'] }, { from: 'Service A', to: ['Service B'] },
      { from: 'Service B', to: ['Service C'] }, { from: 'Service C', to: ['Service A'] },
      { from: 'Service D', to: ['Service E'] }, { from: 'Service E', to: ['Service D'] },
      { from: 'Service B', to: ['Shared Database'] }, { from: 'Service E', to: ['Shared Database'] }],
    cycles: meshCycles,
    reports: [
      { selected: 'Service A', direct: ['API Gateway', 'Service C'], indirect: ['Service B'],
        critical: ['API Gateway', 'Service B'], percentage: 3 / 7 * 100, cycles: [meshCycles[0]] },
      { selected: 'Shared Database', direct: ['Service B', 'Service E'], indirect: ['Service A', 'Service D', 'API Gateway', 'Service C'],
        critical: ['Service B', 'Service E', 'API Gateway'], percentage: 6 / 7 * 100, cycles: meshCycles },
    ],
  },
];

for (const [i, fixture] of demoFixtures.entries()) {
  describe(fixture.name, () => {
    const { components: taxonomy, arrows, cycles, reports } = expected[i];
    const project = buildDemoProject(fixture);
    const { components, dependencies } = project.toObject();
    const namesById = new Map(components.map(({ _id, name }) => [String(_id), name]));
    const nameFor = (id) => namesById.get(String(id));
    const groupNames = (groups) => groups.map((group) => group.map(nameFor));

    it('contains exactly the specified typed components and ordered directed edges', async () => {
      await expect(project.validate()).resolves.toBeUndefined();
      expect(components.map(({ name, type, criticality }) => [name, type, criticality].join(':'))).toEqual(taxonomy);
      const pairs = dependencies.map(({ sourceComponentId, targetComponentId }) => [nameFor(sourceComponentId), nameFor(targetComponentId)]);
      expect(pairs).toEqual(arrows.flatMap(({ from, to }) => to.map((target) => [from, target])));
      const ids = [project.id, ...[...components, ...dependencies].map(({ _id }) => String(_id))];
      expect(ids.every((id) => /^[0-9a-f]{24}$/.test(id))).toBe(true);
      expect(new Set(ids).size).toBe(ids.length);
      expect([...components, ...dependencies].every(({ description }) => description.length > 0)).toBe(true);
      expect(groupNames(findCyclicGroups(buildGraph(components, dependencies)))).toEqual(cycles);
    });

    it.each(reports)('matches independently traced impact for $selected', ({ selected, direct, indirect, critical, percentage, cycles, path }) => {
      const id = components.find(({ name }) => name === selected)._id;
      const result = analyzeImpact(buildGraph(components, dependencies), id);
      expect(names(result.directDependents)).toEqual(direct);
      expect(names(result.indirectDependents)).toEqual(indirect);
      expect(names(result.impactedComponents)).toEqual([...direct, ...indirect]);
      expect(names(result.impactedComponents)).not.toContain(selected);
      expect(result.totalImpactedCount).toBe(direct.length + indirect.length);
      expect(names(result.impactedCriticalComponents)).toEqual(critical);
      expect(result.blastRadiusPercentage).toBeCloseTo(percentage, 10);
      expect(result.impactPaths).toHaveLength(result.totalImpactedCount);
      expect(groupNames(result.cyclicComponentGroups)).toEqual(cycles);
      if (path) expect(result.impactPaths.find(({ componentId }) => nameFor(componentId) === path.at(-1)).path.map(nameFor)).toEqual(path);
    });
  });
}

it('rejects duplicate directed pairs, self-dependencies and foreign endpoints before insertion', () => {
  const fixture = demoFixtures[0];
  const [source, target, description] = fixture.dependencies[0];
  for (const [edge, error] of [
    [[source, target, description], /Duplicate directed dependency/],
    [[source, source, description], /Self-dependencies/],
    [[source, 'Shared Database', description], /targetComponentId/],
  ]) {
    expect(() => buildDemoProject({ ...fixture, dependencies: [...fixture.dependencies, edge] })).toThrow(error);
  }
});
