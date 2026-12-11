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
import { demoExpectations } from './fixtures/demo-expectations.js';

const dbName = `impactlens_test_seed_${randomUUID().replaceAll('-', '')}`;
const uri = `mongodb://127.0.0.1:27017/${dbName}`;
const script = fileURLToPath(new URL('../scripts/seed.js', import.meta.url));
const runSeed = (mongoUri = uri) => promisify(execFile)(process.execPath, [script], {
  env: { ...process.env, MONGODB_URI: mongoUri }, encoding: 'utf8', timeout: 10000,
});
const [commerceId, meshId] = ['f38cba66c41cd3aa7de9e8a1', '45931f55c1e63ab6e1cf0d87'];
const reservedIds = [commerceId, meshId];
const api = request(createApp({ clientOrigin: 'http://127.0.0.1:5173', pingDatabase: async () => {} }));

async function readAndVerifyDemos() {
  const docs = await Promise.all(reservedIds.map((id) => Project.findById(id).lean()));
  for (const [i, project] of docs.entries()) {
    const fixture = demoFixtures[i];
    const expected = demoExpectations[i];
    const built = buildDemoProject(fixture);
    expect(String(project._id)).toBe(reservedIds[i]);
    expect(built.id).toBe(reservedIds[i]);
    expect(project).toMatchObject({ name: fixture.name, description: fixture.description });
    expect(project.components.map(({ name, type, criticality }) => [name, type, criticality].join(':'))).toEqual(expected.components);
    expect(project.components.map(({ _id }) => String(_id))).toEqual(built.components.map(({ id }) => id));
    expect(project.dependencies.map(({ _id }) => String(_id))).toEqual(built.dependencies.map(({ id }) => id));
    const nameOf = new Map(project.components.map(({ name, _id }) => [String(_id), name]));
    const pairs = project.dependencies.map(({ sourceComponentId, targetComponentId }) => [nameOf.get(String(sourceComponentId)), nameOf.get(String(targetComponentId))]);
    expect(pairs).toEqual(expected.arrows.flatMap(({ from, to }) => to.map((target) => [from, target])));
    const connected = new Set(pairs.flat());
    expect(project.components.map(({ name }) => name).filter((name) => !connected.has(name))).toEqual(['Analytics Service']);
    const { body } = await api.get(`/api/projects/${reservedIds[i]}/analysis/cycles`).expect(200);
    expect(body.data.cyclicComponentGroups.map((group) => group.map((id) => nameOf.get(id)))).toEqual(expected.cycles);
  }
  return docs;
}

function withoutTimestamps({ createdAt, updatedAt, components, dependencies, ...project }) {
  const withoutDates = ({ createdAt, updatedAt, ...record }) => record;
  return { ...project, components: components.map(withoutDates), dependencies: dependencies.map(withoutDates) };
}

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
  const [commerce, mesh] = await readAndVerifyDemos();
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

}, 15000);

it('recreates only the deleted demo with the same graph identities and order', async () => {
  await runSeed();
  const [commerce, mesh] = await readAndVerifyDemos();
  expect((await Project.deleteOne({ _id: commerceId })).deletedCount).toBe(1);
  const { stdout } = await runSeed();
  expect(stdout.trim().split(/\r?\n/)).toEqual([
    `Created: Commerce Platform — Demo (${commerceId})`,
    `Skipped: Service Mesh — Demo (${meshId})`,
  ]);
  const [recreated, retained] = await readAndVerifyDemos();
  expect(withoutTimestamps(recreated)).toEqual(withoutTimestamps(commerce));
  expect(retained).toEqual(mesh);
  expect(await Project.countDocuments()).toBe(2);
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
  for (const id of reservedIds) expect(await Project.countDocuments({ _id: id })).toBe(1);
  await readAndVerifyDemos();
}, 15000);
