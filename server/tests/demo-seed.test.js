import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { demoFixtures } from '../src/demo/fixtures.js';
import { buildDemoProject } from '../src/demo/seed.js';
import { Project } from '../src/models/project.js';

const dbName = `impactlens_test_seed_${randomUUID().replaceAll('-', '')}`;
const uri = `mongodb://127.0.0.1:27017/${dbName}`;
const script = fileURLToPath(new URL('../scripts/seed.js', import.meta.url));
const runSeed = (mongoUri = uri) => promisify(execFile)(process.execPath, [script], {
  env: { ...process.env, MONGODB_URI: mongoUri }, encoding: 'utf8', timeout: 10000,
});
const [commerceId, meshId] = demoFixtures.map((fixture) => buildDemoProject(fixture).id);

beforeAll(async () => {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  expect(mongoose.connection.name).toBe(dbName);
});

beforeEach(() => Project.deleteMany({}));

afterAll(async () => {
  try {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
});

it('inserts complete graphs once and preserves a same-name user record and edited seed', async () => {
  const manual = await Project.create({ name: demoFixtures[0].name, description: 'User-owned same-name project' });
  const manualBefore = await Project.findById(manual.id).lean();
  const first = await runSeed();
  expect(first.stdout.match(/^Created:/gm)).toHaveLength(2);
  expect(first.stderr).toBe('');
  const [commerce, mesh] = await Promise.all([commerceId, meshId].map((id) => Project.findById(id).lean()));
  expect([commerce.components.length, commerce.dependencies.length, mesh.components.length, mesh.dependencies.length]).toEqual([12, 16, 8, 9]);
  for (const { createdAt, updatedAt } of [commerce, mesh, ...commerce.components, ...commerce.dependencies, ...mesh.components, ...mesh.dependencies]) {
    expect(Number.isFinite(createdAt.getTime()) && updatedAt >= createdAt).toBe(true);
  }
  await Project.updateOne({ _id: commerceId }, { $set: { name: 'My edited demo', 'components.0.name': 'Edited storefront' } });
  const edited = await Project.findById(commerceId).lean();
  const repeat = await runSeed();
  expect(repeat.stdout.match(/^Skipped:/gm)).toHaveLength(2);
  expect(repeat.stderr).toBe('');
  expect(await Project.countDocuments()).toBe(3);
  expect(await Project.findById(commerceId).lean()).toEqual(edited);
  expect(await Project.findById(meshId).lean()).toEqual(mesh);
  expect(await Project.findById(manual.id).lean()).toEqual(manualBefore);

  const app = createApp({ clientOrigin: 'http://127.0.0.1:5173', pingDatabase: async () => {} });
  const { body } = await request(app).get(`/api/projects/${meshId}/analysis/cycles`).expect(200);
  const namesById = new Map(mesh.components.map(({ name, _id }) => [String(_id), name]));
  expect(body.data.cyclicComponentGroups.map((group) => group.map((id) => namesById.get(id))))
    .toEqual([['Service A', 'Service B', 'Service C'], ['Service D', 'Service E']]);
}, 15000);

it('exits nonzero on a reserved ID collision and leaves existing data intact', async () => {
  await Project.create({ _id: meshId, name: 'Unrelated occupied identifier' });
  const occupied = await Project.findById(meshId).lean();
  await expect(runSeed()).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('Project identifier conflict') });
  expect(await Project.findById(meshId).lean()).toEqual(occupied);
  const commerce = await Project.findById(commerceId).lean();
  expect(commerce.components).toHaveLength(12);
  expect(commerce.dependencies).toHaveLength(16);
}, 15000);

it('rejects invalid configuration without disclosing its value or writing data', async () => {
  await expect(runSeed('invalid-private-mongo-config')).rejects.toMatchObject({
    code: 1, stdout: '', stderr: 'Invalid or missing environment settings: MONGODB_URI\n',
  });
  expect(await Project.countDocuments()).toBe(0);
}, 15000);

it('converges to one copy of each project when commands run concurrently', async () => {
  const runs = await Promise.all([runSeed(), runSeed()]);
  const output = runs.map(({ stdout }) => stdout).join('');
  expect(output.match(/^Created:/gm)).toHaveLength(2);
  expect(output.match(/^Skipped:/gm)).toHaveLength(2);
  expect(await Project.countDocuments()).toBe(2);
}, 15000);
