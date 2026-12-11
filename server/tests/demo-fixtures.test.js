import { describe, expect, it } from 'vitest';
import { analyzeImpact, buildGraph, findCyclicGroups } from '../src/algorithms/graph-analysis.js';
import { demoFixtures } from '../src/demo/fixtures.js';
import { buildDemoProject } from '../src/demo/seed.js';
import { demoExpectations } from './fixtures/demo-expectations.js';

const names = (records) => records.map(({ name }) => name);
for (const [i, fixture] of demoFixtures.entries()) {
  describe(fixture.name, () => {
    const { components: taxonomy, arrows, cycles, reports } = demoExpectations[i];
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
