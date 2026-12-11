import mongoose from 'mongoose';
import { expect, it } from 'vitest';
import { fingerprintGraph } from '../src/services/graph-revision.js';

const date = new Date('2025-01-02T03:04:05.000Z');
const a = 'abc0123456789abc01234567';
const b = 'abc0123456789abc01234568';
const c = 'abc0123456789abc01234569';
const components = [a, b, c].map((_id) => ({ _id, name: 'Component', description: '', type: 'MICROSERVICE',
  criticality: 'HIGH', createdAt: date, updatedAt: date }));
const dependencies = [
  { _id: 'first', sourceComponentId: a, targetComponentId: b, description: '', createdAt: date, updatedAt: date },
  { _id: 'second', sourceComponentId: a, targetComponentId: c, description: '', createdAt: date, updatedAt: date },
];

it('hashes equivalent normalized IDs, timestamps, and explicit fields consistently', () => {
  const equivalent = components.map(({ _id, ...rest }) => ({ ...rest, createdAt: date.toISOString(), _id: new mongoose.Types.ObjectId(_id) }));
  const edges = dependencies.map((edge) => ({ ...edge, targetComponentId: edge.targetComponentId.toUpperCase(), ignored: true }));
  const original = fingerprintGraph(components, dependencies);
  expect(original).toMatch(/^[0-9a-f]{64}$/);
  expect(fingerprintGraph(equivalent, edges)).toBe(original);
});

it('changes with component or dependency metadata even when timestamps are unchanged', () => {
  const original = fingerprintGraph(components, dependencies);
  expect(fingerprintGraph([{ ...components[0], criticality: 'CRITICAL' }, ...components.slice(1)], dependencies)).not.toBe(original);
  expect(fingerprintGraph(components, [{ ...dependencies[0], description: 'Updated' }, dependencies[1]])).not.toBe(original);
});

it('changes for edge additions, removals, replacements with equal counts, and input reordering', () => {
  const original = fingerprintGraph(components, dependencies);
  const replacement = { ...dependencies[0], sourceComponentId: c };
  expect(fingerprintGraph(components, [...dependencies, { ...replacement, _id: 'third' }])).not.toBe(original);
  expect(fingerprintGraph(components, dependencies.slice(1))).not.toBe(original);
  expect(fingerprintGraph(components, [replacement, dependencies[1]])).not.toBe(original);
  expect(fingerprintGraph(components, [...dependencies].reverse())).not.toBe(original);
  expect(fingerprintGraph([...components].reverse(), dependencies)).not.toBe(original);
});
