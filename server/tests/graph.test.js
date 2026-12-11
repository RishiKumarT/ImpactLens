import { randomUUID } from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { MAX_COMPONENTS, MAX_DEPENDENCIES } from '../src/domain/constants.js';
import { Project } from '../src/models/project.js';

const dbName = `impactlens_test_graph_${randomUUID().replaceAll('-', '')}`;
const api = request(createApp({ clientOrigin: 'http://127.0.0.1:5173', pingDatabase: async () => {} }));
const componentBody = { name: 'Service', type: 'MICROSERVICE', criticality: 'HIGH' };
const projectUrl = (id) => `/api/projects/${id}`;
const componentsUrl = (id) => `${projectUrl(id)}/components`;
const dependenciesUrl = (id) => `${projectUrl(id)}/dependencies`;
const id = () => new Types.ObjectId();
const component = (name) => ({ ...componentBody, _id: id(), name });
const pair = (source, target) => ({ sourceComponentId: source._id, targetComponentId: target._id });
const snapshot = (project) => Project.findById(project._id).lean();
const oldTimestamp = new Date('2020-01-01T00:00:00.000Z');

function backdateProject(project) {
  return Project.collection.updateOne({ _id: project._id }, { $set: { updatedAt: oldTimestamp } });
}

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

function expectError(response, status, code) {
  expect(response.status).toBe(status);
  expect(response.body.error).toMatchObject({ code, message: expect.any(String) });
}

async function seedGraph() {
  const [a, b, c] = ['A', 'B', 'C'].map(component);
  const project = await Project.create({ name: 'Graph', components: [a, b, c] });
  return { project, a, b, c };
}

async function seedUnrelatedEdge(project, source, target) {
  const { body } = await api.post(dependenciesUrl(project.id))
    .send({ ...pair(source, target), description: 'Unrelated dependency' }).expect(201);
  const _id = new Types.ObjectId(body.data._id);
  await Project.collection.updateOne({ _id: project._id, 'dependencies._id': _id }, {
    $set: { 'dependencies.$.createdAt': oldTimestamp, 'dependencies.$.updatedAt': oldTimestamp },
  });
  return (await snapshot(project)).dependencies.find((dependency) => dependency._id.equals(_id));
}

function expectOnlyUnrelatedEdge(project, deleted, preserved, unrelated, originalEdge) {
  expect(project.components.map((item) => String(item._id))).toEqual([
    String(preserved._id), String(unrelated._id),
  ]);
  expect(project.dependencies).toStrictEqual([originalEdge]);
  const remainingIds = new Set(project.components.map((item) => String(item._id)));
  expect(remainingIds.has(String(deleted._id))).toBe(false);
  for (const { sourceComponentId, targetComponentId } of project.dependencies) {
    expect(remainingIds.has(String(sourceComponentId))).toBe(true);
    expect(remainingIds.has(String(targetComponentId))).toBe(true);
  }
}

describe('components', () => {
  it('creates, lists, and retrieves an embedded component with server-managed fields', async () => {
    const project = await Project.create({ name: 'Empty' });
    const root = componentsUrl(project.id);
    await api.get(root).expect(200, { data: [] });
    await backdateProject(project);
    const response = await api.post(root).send({ ...componentBody, name: ' API ', description: ' Public API ' }).expect(201);
    const created = response.body.data;
    expect(created).toMatchObject({ ...componentBody, name: 'API', description: 'Public API' });
    expect(created._id).toMatch(/^[a-f\d]{24}$/);
    expect(created.createdAt).toBe(created.updatedAt);
    expect(new Date(created.createdAt).toISOString()).toBe(created.createdAt);
    expect(response.headers.location).toBe(`${root}/${created._id}`);
    await api.get(root).expect(200, { data: [created] });
    await api.get(`${componentsUrl(project.id.toUpperCase())}/${created._id.toUpperCase()}`)
      .expect(200, { data: created });
    const persisted = await snapshot(project);
    expect(persisted.updatedAt.getTime()).toBeGreaterThan(oldTimestamp.getTime());
    expect(persisted.components[0]).toMatchObject({
      name: created.name, createdAt: new Date(created.createdAt), updatedAt: new Date(created.updatedAt),
    });
  });

  it('updates only component metadata, retains the creation timestamp, and preserves dependencies', async () => {
    const { project, a, b } = await seedGraph();
    await api.post(dependenciesUrl(project.id)).send(pair(a, b)).expect(201);
    await Project.collection.updateOne({ _id: project._id }, {
      $set: {
        updatedAt: oldTimestamp,
        'components.$[].createdAt': oldTimestamp,
        'components.$[].updatedAt': oldTimestamp,
      },
    });
    const before = await snapshot(project);
    const fields = { name: 'Public gateway', description: 'Edge', type: 'API_GATEWAY', criticality: 'CRITICAL' };
    const { body } = await api.patch(`${componentsUrl(project.id)}/${a._id}`).send(fields).expect(200);
    const after = await snapshot(project);
    expect(body.data).toMatchObject({ ...fields, _id: String(a._id), createdAt: before.components[0].createdAt.toISOString() });
    expect(after.components[0]).toMatchObject({ ...fields, createdAt: oldTimestamp });
    expect(after.components[0].updatedAt.getTime()).toBeGreaterThan(before.components[0].updatedAt.getTime());
    expect(after.updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime());
    expect(after.components.slice(1)).toStrictEqual(before.components.slice(1));
    expect(after.dependencies).toEqual(before.dependencies);
  });

  it.each([
    { name: undefined }, { name: ' ' }, { name: 'x'.repeat(101) }, { description: 'x'.repeat(501) },
    { type: 'RANDOM' }, { criticality: 'RANDOM' }, { _id: id() }, { createdAt: '2025-01-01' }, { unexpected: true },
  ])('rejects invalid or server-managed create fields %#', async (changes) => {
    const project = await Project.create({ name: 'Empty' });
    expectError(await api.post(componentsUrl(project.id)).send({ ...componentBody, ...changes }), 400, 'VALIDATION_ERROR');
    expect((await snapshot(project)).components).toEqual([]);
  });

  it.each([{}, { name: ' ' }, { type: 'RANDOM' }, { updatedAt: '2025-01-01' }, { dependencies: [] }])(
    'rejects invalid or server-managed patch fields %#', async (body) => {
      const { project, a } = await seedGraph();
      const before = await snapshot(project);
      expectError(await api.patch(`${componentsUrl(project.id)}/${a._id}`).send(body), 400, 'VALIDATION_ERROR');
      expect(await snapshot(project)).toEqual(before);
    },
  );

  it('validates both project and component identifiers', async () => {
    expectError(await api.get(componentsUrl('bad')), 400, 'VALIDATION_ERROR');
    expectError(await api.post(componentsUrl('bad')).send(componentBody), 400, 'VALIDATION_ERROR');
    expectError(await api.patch(`${componentsUrl(id())}/bad`).send({ name: 'New' }), 400, 'VALIDATION_ERROR');
    expectError(await api.delete(`${componentsUrl(id())}/bad`), 400, 'VALIDATION_ERROR');
  });

  it('rejects missing projects and missing or foreign components without mutating either project', async () => {
    const { project, a } = await seedGraph();
    const other = await Project.create({ name: 'Other' });
    const missing = componentsUrl(id());
    expectError(await api.get(missing), 404, 'PROJECT_NOT_FOUND');
    expectError(await api.post(missing).send(componentBody), 404, 'PROJECT_NOT_FOUND');
    expectError(await api.get(`${missing}/${a._id}`), 404, 'PROJECT_NOT_FOUND');
    expectError(await api.get(`${componentsUrl(project.id)}/${id()}`), 404, 'COMPONENT_NOT_FOUND');
    const foreign = `${componentsUrl(other.id)}/${a._id}`;
    expectError(await api.get(foreign), 404, 'COMPONENT_NOT_FOUND');
    expectError(await api.patch(foreign).send({ name: 'Wrong project' }), 404, 'COMPONENT_NOT_FOUND');
    expectError(await api.delete(foreign), 404, 'COMPONENT_NOT_FOUND');
    expect((await snapshot(project)).components[0].name).toBe(a.name);
    expect((await snapshot(other)).components).toEqual([]);
  });

  it('admits only one of five concurrent component creates at 199 of 200 components', async () => {
    const project = await Project.create({
      name: 'Almost full',
      components: Array.from({ length: MAX_COMPONENTS - 1 }, (_, index) => component(`Existing ${index}`)),
    });
    const outcomes = await Promise.all(Array.from({ length: 5 }, (_, index) => (
      api.post(componentsUrl(project.id)).send({ ...componentBody, name: `New ${index}` })
    )));
    const accepted = outcomes.filter(({ status }) => status === 201);
    expect(accepted).toHaveLength(1);
    outcomes.filter(({ status }) => status !== 201).forEach((response) => (
      expectError(response, 409, 'COMPONENT_CAPACITY_EXCEEDED')
    ));
    const persisted = await snapshot(project);
    expect(persisted.components).toHaveLength(MAX_COMPONENTS);
    expect(persisted.components.at(-1).name).toBe(accepted[0].body.data.name);
  });

  it('deletes a component and both directions of incident edges while retaining unrelated data', async () => {
    const { project, a, b, c } = await seedGraph();
    const root = dependenciesUrl(project.id);
    await api.post(root).send(pair(a, b)).expect(201);
    await api.post(root).send(pair(c, a)).expect(201);
    const originalEdge = await seedUnrelatedEdge(project, b, c);
    await backdateProject(project);
    const member = `${componentsUrl(project.id)}/${a._id}`;
    await api.delete(member).expect(204, '');
    const persisted = await snapshot(project);
    expect(persisted.updatedAt.getTime()).toBeGreaterThan(oldTimestamp.getTime());
    expectOnlyUnrelatedEdge(persisted, a, b, c, originalEdge);
    expectError(await api.get(member), 404, 'COMPONENT_NOT_FOUND');
    expectError(await api.patch(member).send({ name: 'Gone' }), 404, 'COMPONENT_NOT_FOUND');
  });
});

describe('dependencies', () => {
  it('creates, lists, and deletes one directed relationship in its owning project', async () => {
    const { project, a, b } = await seedGraph();
    const root = dependenciesUrl(project.id);
    await backdateProject(project);
    const response = await api.post(root).send({ ...pair(a, b), description: ' Calls API ' }).expect(201);
    const dependency = response.body.data;
    expect(dependency).toMatchObject({
      sourceComponentId: String(a._id), targetComponentId: String(b._id), description: 'Calls API',
    });
    expect(dependency._id).toMatch(/^[a-f\d]{24}$/);
    expect(new Date(dependency.createdAt).toISOString()).toBe(dependency.updatedAt);
    await api.get(root).expect(200, { data: [dependency] });
    const afterCreate = await snapshot(project);
    expect(afterCreate.dependencies[0]).toMatchObject(pair(a, b));
    expect(afterCreate.updatedAt.getTime()).toBeGreaterThan(oldTimestamp.getTime());
    const other = await Project.create({ name: 'Other' });
    expectError(await api.delete(`${dependenciesUrl(other.id)}/${dependency._id}`), 404, 'DEPENDENCY_NOT_FOUND');
    expect((await snapshot(project)).dependencies).toHaveLength(1);
    await api.patch(response.headers.location).send(pair(b, a)).expect(404);
    await backdateProject(project);
    await api.delete(response.headers.location).expect(204, '');
    expectError(await api.delete(response.headers.location), 404, 'DEPENDENCY_NOT_FOUND');
    const afterDelete = await snapshot(project);
    expect(afterDelete.dependencies).toEqual([]);
    expect(afterDelete.updatedAt.getTime()).toBeGreaterThan(oldTimestamp.getTime());
    expect(afterDelete.components).toStrictEqual(afterCreate.components);
  });

  it('accepts reverse and circular edges and matches both endpoints on the same existing edge', async () => {
    const { project, a, b, c } = await seedGraph();
    const root = dependenciesUrl(project.id);
    await api.post(root).send(pair(a, c)).expect(201);
    await api.post(root).send(pair(c, b)).expect(201);
    await api.post(root).send(pair(a, b)).expect(201);
    await api.post(root).send(pair(b, a)).expect(201);
    expectError(await api.post(root).send({ ...pair(a, b), description: 'Another label' }), 409, 'DUPLICATE_DEPENDENCY');
    expect((await snapshot(project)).dependencies).toMatchObject([pair(a, c), pair(c, b), pair(a, b), pair(b, a)]);
  });

  it('rejects self-dependencies even when hex case differs, absent endpoints, and foreign endpoints', async () => {
    const { project, a, b } = await seedGraph();
    const foreign = component('Foreign');
    await Project.create({ name: 'Other', components: [foreign] });
    const root = dependenciesUrl(project.id);
    expectError(await api.post(root).send({ sourceComponentId: a._id, targetComponentId: String(a._id).toUpperCase() }), 400, 'SELF_DEPENDENCY');
    for (const body of [pair(a, { _id: id() }), pair({ _id: id() }, b), pair(a, foreign), pair(foreign, b)]) {
      expectError(await api.post(root).send(body), 404, 'COMPONENT_NOT_FOUND');
    }
    expect((await snapshot(project)).dependencies).toEqual([]);
  });

  it('validates dependency identifiers and bodies and requires a project for every method', async () => {
    const { project, a, b } = await seedGraph();
    const root = dependenciesUrl(project.id);
    for (const body of [
      {}, { sourceComponentId: a._id }, { sourceComponentId: 'bad', targetComponentId: b._id },
      { sourceComponentId: a._id, targetComponentId: 'bad' }, { ...pair(a, b), updatedAt: '2025-01-01' },
      { ...pair(a, b), description: 'x'.repeat(501) },
    ]) {
      expectError(await api.post(root).send(body), 400, 'VALIDATION_ERROR');
    }
    expectError(await api.get(dependenciesUrl('bad')), 400, 'VALIDATION_ERROR');
    expectError(await api.delete(`${root}/bad`), 400, 'VALIDATION_ERROR');
    const missing = dependenciesUrl(id());
    expectError(await api.get(missing), 404, 'PROJECT_NOT_FOUND');
    expectError(await api.post(missing).send(pair(a, b)), 404, 'PROJECT_NOT_FOUND');
    expectError(await api.delete(`${missing}/${id()}`), 404, 'PROJECT_NOT_FOUND');
    expect((await snapshot(project)).dependencies).toEqual([]);
  });

  it('admits only one of eight concurrent requests for the same endpoint pair', async () => {
    const { project, a, b } = await seedGraph();
    const results = await Promise.all(Array.from({ length: 8 }, (_, index) => (
      api.post(dependenciesUrl(project.id)).send({ ...pair(a, b), description: `Request ${index}` })
    )));
    const accepted = results.filter(({ status }) => status === 201);
    expect(accepted).toHaveLength(1);
    results.filter(({ status }) => status !== 201).forEach((response) => expectError(response, 409, 'DUPLICATE_DEPENDENCY'));
    const persisted = await snapshot(project);
    expect(persisted.dependencies).toHaveLength(1);
    expect(persisted.dependencies[0]).toMatchObject({ ...pair(a, b), description: accepted[0].body.data.description });
  });

  it('admits only one of five distinct concurrent inserts at 1,999 of 2,000 dependencies', async () => {
    const nodes = Array.from({ length: 50 }, (_, index) => component(`Node ${index}`));
    const candidates = Array.from({ length: MAX_DEPENDENCIES + 4 }, (_, index) => {
      const source = index % nodes.length;
      const target = (source + 1 + Math.floor(index / nodes.length)) % nodes.length;
      return pair(nodes[source], nodes[target]);
    });
    const project = await Project.create({
      name: 'Almost full', components: nodes, dependencies: candidates.slice(0, MAX_DEPENDENCIES - 1),
    });
    const results = await Promise.all(candidates.slice(MAX_DEPENDENCIES - 1).map((body) => (
      api.post(dependenciesUrl(project.id)).send(body)
    )));
    const accepted = results.filter(({ status }) => status === 201);
    expect(accepted).toHaveLength(1);
    results.filter(({ status }) => status !== 201).forEach((response) => expectError(response, 409, 'DEPENDENCY_CAPACITY_EXCEEDED'));
    const persisted = await snapshot(project);
    expect(persisted.dependencies).toHaveLength(MAX_DEPENDENCIES);
    expect(String(persisted.dependencies.at(-1)._id)).toBe(accepted[0].body.data._id);
  }, 15000);
});

describe('concurrent graph integrity', () => {
  it.each(['source', 'target'])('preserves unrelated edges for both orderings and concurrent deletion of the %s', async (endpoint) => {
    for (const ordering of ['insert first', 'delete first', 'concurrent']) {
      const { project, a, b, c } = await seedGraph();
      const root = dependenciesUrl(project.id);
      await api.post(root).send(pair(a, b)).expect(201);
      await api.post(root).send(pair(b, a)).expect(201);
      const originalEdge = await seedUnrelatedEdge(project, b, c);
      const body = endpoint === 'source' ? pair(a, c) : pair(c, a);
      const insert = () => api.post(root).send(body);
      const remove = () => api.delete(`${componentsUrl(project.id)}/${a._id}`).expect(204);
      if (ordering === 'insert first') {
        await insert().expect(201);
        await remove();
      } else if (ordering === 'delete first') {
        await remove();
        expectError(await insert(), 404, 'COMPONENT_NOT_FOUND');
      } else {
        const [result] = await Promise.all([insert(), remove()]);
        if (result.status !== 201) expectError(result, 404, 'COMPONENT_NOT_FOUND');
      }
      expectOnlyUnrelatedEdge(await snapshot(project), a, b, c, originalEdge);
    }
  });

  it('cannot recreate a deleted project when component and dependency writes race with deletion', async () => {
    for (const ordering of ['writes first', 'delete first', 'concurrent']) {
      const { project, a, b } = await seedGraph();
      const createComponent = () => api.post(componentsUrl(project.id)).send(componentBody);
      const updateComponent = () => api.patch(`${componentsUrl(project.id)}/${a._id}`).send({ name: 'Renamed' });
      const insertDependency = () => api.post(dependenciesUrl(project.id)).send(pair(a, b));
      const remove = () => api.delete(projectUrl(project.id)).expect(204);

      if (ordering === 'writes first') {
        await createComponent().expect(201);
        await updateComponent().expect(200);
        await insertDependency().expect(201);
        await remove();
      } else if (ordering === 'delete first') {
        await remove();
      } else {
        const [created, updated, inserted] = await Promise.all([
          createComponent(), updateComponent(), insertDependency(), remove(),
        ]);
        if (created.status !== 201) expectError(created, 404, 'PROJECT_NOT_FOUND');
        if (updated.status !== 200) expectError(updated, 404, 'PROJECT_NOT_FOUND');
        if (inserted.status !== 201) expectError(inserted, 404, 'PROJECT_NOT_FOUND');
      }

      expectError(await createComponent(), 404, 'PROJECT_NOT_FOUND');
      expectError(await updateComponent(), 404, 'PROJECT_NOT_FOUND');
      expectError(await insertDependency(), 404, 'PROJECT_NOT_FOUND');
      expect(await snapshot(project)).toBeNull();
    }
  });

  it('cannot resurrect a component when metadata update races with deletion', async () => {
    const { project, a, b, c } = await seedGraph();
    const originalEdge = await seedUnrelatedEdge(project, b, c);
    const member = `${componentsUrl(project.id)}/${a._id}`;
    const [updated] = await Promise.all([
      api.patch(member).send({ name: 'Renamed' }), api.delete(member).expect(204),
    ]);
    if (updated.status !== 200) expectError(updated, 404, 'COMPONENT_NOT_FOUND');
    expectOnlyUnrelatedEdge(await snapshot(project), a, b, c, originalEdge);
  });
});
