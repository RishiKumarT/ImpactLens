import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { Project } from '../src/models/project.js';

const dbName = `impactlens_test_${randomUUID().replaceAll('-', '')}`;
const api = request(createApp({ clientOrigin: 'http://127.0.0.1:5173', pingDatabase: async () => {} }));
const root = '/api/projects';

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

function seedGraphProject() {
  const source = { _id: new mongoose.Types.ObjectId(), name: 'API', type: 'MICROSERVICE', criticality: 'HIGH' };
  const target = { _id: new mongoose.Types.ObjectId(), name: 'Database', type: 'DATABASE', criticality: 'CRITICAL' };
  return Project.create({
    name: 'Commerce',
    components: [source, target],
    dependencies: [{ sourceComponentId: source._id, targetComponentId: target._id }],
  });
}

describe('project API', () => {
  it('creates and persists metadata, timestamps and empty graph arrays', async () => {
    const response = await api.post(root).send({ name: ' Commerce ', description: ' Store ' }).expect(201);
    const project = response.body.data;
    expect(project).toMatchObject({ name: 'Commerce', description: 'Store', components: [], dependencies: [] });
    expect(project._id).toMatch(/^[0-9a-f]{24}$/);
    expect(response.headers.location).toBe(`${root}/${project._id}`);
    const persisted = await Project.findById(project._id).lean();
    expect(persisted).toMatchObject({ name: 'Commerce', description: 'Store', components: [], dependencies: [] });
    expect(project.createdAt).toBe(persisted.createdAt.toISOString());
    expect(project.updatedAt).toBe(persisted.updatedAt.toISOString());
    await api.get(response.headers.location).expect(200, { data: project });
  });

  it.each([
    {}, { name: '   ' }, { name: 123 }, { name: 'x'.repeat(101) },
    { name: 'API', description: null }, { name: 'API', description: 'x'.repeat(501) },
    { name: 'API', components: [] }, { name: 'API', dependencies: [] },
    { name: 'API', _id: '507f1f77bcf86cd799439011' }, { name: 'API', createdAt: '2025-01-01' },
  ])('rejects invalid or server-managed create fields %#', async (body) => {
    const response = await api.post(root).send(body).expect(400);
    expect(response.body.error).toMatchObject({ code: 'VALIDATION_ERROR', details: expect.any(Array) });
    expect(await Project.countDocuments()).toBe(0);
  });

  it('lists summary counts without the embedded graph', async () => {
    const project = await seedGraphProject();
    const empty = await Project.create({ name: 'Empty' });
    const { body } = await api.get(root).expect(200);
    expect(body.data).toHaveLength(2);
    expect(body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ _id: project.id, name: 'Commerce', componentCount: 2, dependencyCount: 1 }),
      expect.objectContaining({ _id: empty.id, name: 'Empty', componentCount: 0, dependencyCount: 0 }),
    ]));
    for (const summary of body.data) {
      expect(Object.keys(summary).sort()).toEqual([
        '_id', 'componentCount', 'createdAt', 'dependencyCount', 'description', 'name', 'updatedAt',
      ]);
    }
  });

  it('returns the embedded graph on an individual read and preserves it through updates', async () => {
    const project = await seedGraphProject();
    const url = `${root}/${project.id}`;
    const before = (await api.get(url).expect(200)).body.data;
    expect(before.components).toHaveLength(2);
    expect(before.dependencies[0]).toMatchObject({
      sourceComponentId: before.components[0]._id, targetComponentId: before.components[1]._id,
    });
    const { body } = await api.patch(url).send({ name: ' Retail ', description: 'New description' }).expect(200);
    expect(body.data).toMatchObject({
      name: 'Retail', description: 'New description', createdAt: before.createdAt,
      components: before.components, dependencies: before.dependencies,
    });
    await api.patch(url).send({ description: '' }).expect(200);
    expect((await Project.findById(project.id).lean())).toMatchObject({ name: 'Retail', description: '' });
  });

  it.each([
    {}, { name: '' }, { components: [] }, { dependencies: [] }, { updatedAt: '2025-01-01' },
    { name: 'Changed', $set: { components: [] } },
  ])('rejects invalid or server-managed patch fields %#', async (body) => {
    const project = await seedGraphProject();
    const response = await api.patch(`${root}/${project.id}`).send(body).expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    const persisted = await Project.findById(project.id).lean();
    expect(persisted).toMatchObject({ name: 'Commerce', components: expect.any(Array) });
    expect(persisted.components).toHaveLength(2);
    expect(persisted.dependencies).toHaveLength(1);
  });

  it.each(['get', 'patch', 'delete'])('rejects invalid ObjectIds for %s', async (method) => {
    const response = await api[method](`${root}/not-an-id`).expect(400);
    expect(response.body.error).toMatchObject({
      code: 'VALIDATION_ERROR', details: [expect.objectContaining({ field: 'params.projectId' })],
    });
  });

  it.each(['get', 'patch', 'delete'])('returns 404 for a missing project on %s', async (method) => {
    const operation = api[method](`${root}/${new mongoose.Types.ObjectId()}`);
    if (method === 'patch') operation.send({ name: 'No upsert' });
    await operation.expect(404, { error: { code: 'PROJECT_NOT_FOUND', message: 'Project not found.' } });
    expect(await Project.countDocuments()).toBe(0);
  });

  it('deletes the project and its graph as one document', async () => {
    const project = await seedGraphProject();
    await api.delete(`${root}/${project.id}`).expect(204, '');
    await api.get(`${root}/${project.id}`).expect(404);
    expect(await Project.findById(project.id)).toBeNull();
    expect((await mongoose.connection.db.listCollections().toArray()).map(({ name }) => name)).toEqual(['projects']);
  });

  it('cannot recreate a project or its graph when metadata update races with deletion', async () => {
    for (const ordering of ['update first', 'delete first', 'concurrent']) {
      const project = await seedGraphProject();
      const url = `${root}/${project.id}`;
      const update = () => api.patch(url).send({ name: 'Renamed' });
      const remove = () => api.delete(url).expect(204);

      if (ordering === 'update first') {
        const { body } = await update().expect(200);
        expect(body.data.name).toBe('Renamed');
        expect(body.data.components).toHaveLength(2);
        expect(body.data.dependencies).toHaveLength(1);
        await remove();
      } else if (ordering === 'delete first') {
        await remove();
      } else {
        const [result] = await Promise.all([update(), remove()]);
        expect([200, 404]).toContain(result.status);
        if (result.status === 404) expect(result.body.error.code).toBe('PROJECT_NOT_FOUND');
      }

      await update().expect(404, { error: { code: 'PROJECT_NOT_FOUND', message: 'Project not found.' } });
      expect(await Project.findById(project.id)).toBeNull();
      expect(await Project.countDocuments()).toBe(0);
      expect((await mongoose.connection.db.listCollections().toArray()).map(({ name }) => name)).toEqual(['projects']);
    }
  });

  it('returns a safe 400 for a malformed URL parameter before validation', async () => {
    await api.get(`${root}/%ZZ/components`).expect(400, {
      error: { code: 'INVALID_URL_ENCODING', message: 'A URL parameter contains invalid encoding.' },
    });
  });

  it('handles malformed and oversized JSON and unmapped routes consistently', async () => {
    await api.post(root).type('json').send('{"name":').expect(400, {
      error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
    });
    await api.post(root).send({ name: 'x'.repeat(17_000) }).expect(413, {
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 16 KB.' },
    });
    await api.get('/api/unknown').expect(404, {
      error: { code: 'ROUTE_NOT_FOUND', message: 'Route not found.' },
    });
  });

  it.each([
    ['service failure', new Error('Internal database details')],
    ['unrelated URIError', Object.assign(new URIError('Internal URI details'), { status: 400, statusCode: 400 })],
  ])('returns a generic 500 for an unexpected %s', async (_label, error) => {
    const aggregate = vi.spyOn(Project, 'aggregate').mockRejectedValueOnce(error);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await api.get(root).expect(500, {
        error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
      });
      expect(log).toHaveBeenCalledWith('Unexpected request error.');
    } finally {
      aggregate.mockRestore();
      log.mockRestore();
    }
  });
});
