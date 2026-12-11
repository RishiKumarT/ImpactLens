import { randomUUID } from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { Project } from '../src/models/project.js';

const dbName = `impactlens_test_analysis_${randomUUID().replaceAll('-', '')}`;
const api = request(createApp({ clientOrigin: 'http://127.0.0.1:5173', pingDatabase: async () => {} }));
const projectUrl = (id) => `/api/projects/${id}`;
const ids = (components) => components.map(({ _id }) => _id);
const revision = () => expect.stringMatching(/^[0-9a-f]{64}$/);

beforeAll(async () => {
  await mongoose.connect('mongodb://127.0.0.1:27017', { dbName, serverSelectionTimeoutMS: 5000 });
  expect(mongoose.connection.name).toBe(dbName);
});

beforeEach(async () => {
  await Project.deleteMany({});
});

afterAll(async () => {
  try {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
});

function seedProject(names, pairs = []) {
  const components = names.map((name) => ({
    _id: new Types.ObjectId(), name, type: 'MICROSERVICE', criticality: name === 'A' ? 'CRITICAL' : 'HIGH',
  }));
  const idByName = new Map(components.map(({ name, _id }) => [name, _id]));
  const dependencies = pairs.map(([source, target]) => ({
    sourceComponentId: idByName.get(source), targetComponentId: idByName.get(target),
  }));
  return Project.create({ name: 'Analysis project', components, dependencies });
}

describe('graph and analysis endpoints', () => {
  it('reads one project document and returns the graph in stored order, including isolated components', async () => {
    const project = await seedProject(['A', 'B', 'C'], [['B', 'A']]);
    const [a, b, c] = project.components;
    const read = vi.spyOn(Project, 'findById');
    try {
      const { body } = await api.get(`${projectUrl(project.id)}/graph`).expect(200);
      expect(read).toHaveBeenCalledTimes(1);
      expect(read).toHaveBeenCalledWith(project.id, { components: 1, dependencies: 1 });
      expect(Object.keys(body.data)).toEqual(['components', 'dependencies', 'graphRevision']);
      expect(body.data.graphRevision).toEqual(revision());
      expect(ids(body.data.components)).toEqual([a.id, b.id, c.id]);
      expect(body.data.components[0]).toMatchObject({ name: 'A', type: 'MICROSERVICE', criticality: 'CRITICAL' });
      expect(body.data.dependencies).toMatchObject([{
        _id: project.dependencies[0].id, sourceComponentId: b.id, targetComponentId: a.id,
        description: '', createdAt: expect.any(String), updatedAt: expect.any(String),
      }]);
    } finally {
      read.mockRestore();
    }
  });

  it('retrieves empty arrays for an empty project and rejects unknown impact selections', async () => {
    const project = await seedProject([]);
    const url = projectUrl(project.id);
    const graph = await api.get(`${url}/graph`).expect(200);
    expect(graph.body.data).toEqual({ components: [], dependencies: [], graphRevision: revision() });
    await api.get(`${url}/analysis/cycles`).expect(200, { data: { cyclicComponentGroups: [], graphRevision: graph.body.data.graphRevision } });
    const { body } = await api.get(`${url}/analysis/impact/${new Types.ObjectId()}`).expect(404);
    expect(body.error.code).toBe('COMPONENT_NOT_FOUND');
  });

  it('returns shortest paths, impact classifications, critical records and unrounded blast radius', async () => {
    const project = await seedProject(['A', 'B', 'C', 'D'], [['A', 'B'], ['B', 'C']]);
    const [a, b, c] = project.components;
    const read = vi.spyOn(Project, 'findById');
    try {
      const { body } = await api.get(`${projectUrl(project.id)}/analysis/impact/${c.id.toUpperCase()}`).expect(200);
      expect(read).toHaveBeenCalledTimes(1);
      const report = body.data;
      expect(report).toEqual({
        selectedComponent: expect.objectContaining({ _id: c.id, name: 'C' }),
        totalComponentCount: 4,
        directDependencies: [],
        directDependents: [expect.objectContaining({ _id: b.id })],
        indirectDependents: [expect.objectContaining({ _id: a.id })],
        impactedComponents: [expect.objectContaining({ _id: b.id }), expect.objectContaining({ _id: a.id })],
        totalImpactedCount: 2,
        blastRadiusPercentage: 2 / 3 * 100,
        impactPaths: [{ componentId: b.id, path: [c.id, b.id] }, { componentId: a.id, path: [c.id, b.id, a.id] }],
        impactedCriticalComponents: [expect.objectContaining({ _id: a.id, criticality: 'CRITICAL' })],
        cyclicComponentGroups: [],
        graphRevision: revision(),
      });
    } finally {
      read.mockRestore();
    }
  });

  it('uses persisted dependency order to choose a shortest path in a diamond', async () => {
    const project = await seedProject(['Top', 'Left', 'Right', 'Base'], [
      ['Top', 'Left'], ['Right', 'Base'], ['Top', 'Right'], ['Left', 'Base'],
    ]);
    const [top, left, right, base] = project.components;
    const { body } = await api.get(`${projectUrl(project.id)}/analysis/impact/${base.id}`).expect(200);
    expect(ids(body.data.directDependents)).toEqual([right.id, left.id]);
    expect(ids(body.data.indirectDependents)).toEqual([top.id]);
    expect(body.data.impactPaths.at(-1)).toEqual({ componentId: top.id, path: [base.id, right.id, top.id] });
    expect(body.data.blastRadiusPercentage).toBe(100);

    const dependencies = project.toObject().dependencies;
    await Project.collection.updateOne({ _id: project._id }, { $set: {
      dependencies: [dependencies[0], dependencies[3], dependencies[2], dependencies[1]],
    } });
    const reordered = await api.get(`${projectUrl(project.id)}/analysis/impact/${base.id}`).expect(200);
    expect(reordered.body.data.impactPaths.at(-1)).toEqual({ componentId: top.id, path: [base.id, left.id, top.id] });
    expect(reordered.body.data.graphRevision).not.toBe(body.data.graphRevision);
  });

  it('returns the same revision from each endpoint and repeats it on unchanged reads', async () => {
    const project = await seedProject(['A', 'B'], [['A', 'B'], ['B', 'A']]);
    const url = projectUrl(project.id);
    const read = vi.spyOn(Project, 'findById');
    try {
      const results = await Promise.all(['/graph', '/analysis/cycles', `/analysis/impact/${project.components[0].id}`, '/graph']
        .map((suffix) => api.get(`${url}${suffix}`).expect(200)));
      const revisions = results.map(({ body }) => body.data.graphRevision);
      expect(revisions[0]).toEqual(revision());
      expect(new Set(revisions).size).toBe(1);
      expect(read).toHaveBeenCalledTimes(4);
    } finally {
      read.mockRestore();
    }
  });

  it('reports all cycle groups on the cycle endpoint and only relevant groups on impact', async () => {
    const project = await seedProject(['A', 'B', 'C', 'D', 'E'], [
      ['A', 'B'], ['B', 'A'], ['C', 'D'], ['D', 'C'], ['B', 'C'], ['A', 'E'],
    ]);
    const [a, b, c, d, e] = project.components;
    const url = projectUrl(project.id);
    const cycles = await api.get(`${url}/analysis/cycles`).expect(200);
    const groups = [[a.id, b.id], [c.id, d.id]];
    expect(cycles.body.data).toEqual({ cyclicComponentGroups: groups, graphRevision: revision() });
    const { body } = await api.get(`${url}/analysis/impact/${e.id}`).expect(200);
    expect(body.data.cyclicComponentGroups).toEqual([[a.id, b.id]]);
    expect(ids(body.data.impactedComponents)).toEqual([a.id, b.id]);
    const downstream = await api.get(`${url}/analysis/impact/${c.id}`).expect(200);
    expect(downstream.body.data.cyclicComponentGroups).toEqual(groups);
    expect(ids(downstream.body.data.impactedComponents)).toEqual([d.id, b.id, a.id]);
    expect(downstream.body.data.graphRevision).toBe(cycles.body.data.graphRevision);
  });

  it('returns scoped 404s for missing projects and for a selection from another project', async () => {
    const project = await seedProject(['A']);
    const other = await seedProject(['B']);
    const missing = projectUrl(new Types.ObjectId());
    for (const suffix of ['/graph', '/analysis/cycles', `/analysis/impact/${project.components[0].id}`]) {
      const response = await api.get(`${missing}${suffix}`).expect(404);
      expect(response.body.error.code).toBe('PROJECT_NOT_FOUND');
    }
    const url = projectUrl(project.id);
    const response = await api.get(`${url}/analysis/impact/${other.components[0].id}`).expect(404);
    expect(response.body.error.code).toBe('COMPONENT_NOT_FOUND');
    const { body } = await api.get(`${url}/graph`).expect(200);
    expect(ids(body.data.components)).toEqual([project.components[0].id]);
  });

  it('rejects invalid project and component identifiers before the graph read', async () => {
    const read = vi.spyOn(Project, 'findById');
    try {
      for (const url of [
        '/api/projects/bad/graph', '/api/projects/bad/analysis/cycles',
        `/api/projects/bad/analysis/impact/${new Types.ObjectId()}`,
        `${projectUrl(new Types.ObjectId())}/analysis/impact/bad`,
      ]) {
        const { body } = await api.get(url).expect(400);
        expect(body.error.code).toBe('VALIDATION_ERROR');
      }
      expect(read).not.toHaveBeenCalled();
    } finally {
      read.mockRestore();
    }
  });

  it('reflects dependency creation and component deletion without stale analysis', async () => {
    const project = await seedProject(['A', 'B', 'C', 'D'], [['A', 'B'], ['B', 'C']]);
    const [a, b, c, d] = project.components;
    const url = projectUrl(project.id);
    const makeEdge = (source, target) => api.post(`${url}/dependencies`)
      .send({ sourceComponentId: source.id, targetComponentId: target.id }).expect(201);
    await makeEdge(c, b);
    await makeEdge(d, b);
    const before = await api.get(`${url}/analysis/impact/${c.id}`).expect(200);
    expect(ids(before.body.data.directDependencies)).toEqual([b.id]);
    expect(ids(before.body.data.impactedComponents)).toEqual([b.id, a.id, d.id]);
    expect(before.body.data.cyclicComponentGroups).toEqual([[b.id, c.id]]);
    await api.delete(`${url}/components/${b.id}`).expect(204);
    const cycles = await api.get(`${url}/analysis/cycles`).expect(200);
    expect(cycles.body.data).toEqual({ cyclicComponentGroups: [], graphRevision: revision() });
    expect(cycles.body.data.graphRevision).not.toBe(before.body.data.graphRevision);
    const after = await api.get(`${url}/analysis/impact/${c.id}`).expect(200);
    expect(after.body.data).toMatchObject({
      totalComponentCount: 3, totalImpactedCount: 0, blastRadiusPercentage: 0,
      directDependencies: [], impactedComponents: [], impactPaths: [], cyclicComponentGroups: [],
    });
    const persisted = await Project.findById(project.id).lean();
    expect(persisted.components.map(({ _id }) => String(_id))).toEqual([a.id, c.id, d.id]);
    expect(persisted.dependencies).toEqual([]);
  });

  it('returns a generic 500 for malformed persisted graph data on every read endpoint', async () => {
    const project = await seedProject(['A', 'B'], [['A', 'B']]);
    await Project.collection.updateOne({ _id: project._id }, {
      $set: { 'dependencies.0.targetComponentId': new Types.ObjectId() },
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      for (const suffix of ['/graph', '/analysis/cycles', `/analysis/impact/${project.components[0].id}`]) {
        await api.get(`${projectUrl(project.id)}${suffix}`).expect(500, {
          error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
        });
      }
    } finally {
      log.mockRestore();
    }
  });
});
