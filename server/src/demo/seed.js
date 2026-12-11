import { createHash } from 'node:crypto';
import { buildGraph } from '../algorithms/graph-analysis.js';
import { Project } from '../models/project.js';
import { createComponentBody, createDependencyBody } from '../validators/graph.js';
import { createProjectBody } from '../validators/project.js';
import { demoFixtures } from './fixtures.js';

function seedId(...parts) {
  return createHash('sha256').update(JSON.stringify(['impactlens-demo', ...parts])).digest('hex').slice(0, 24);
}

export function buildDemoProject({ key, name, description, components, dependencies }) {
  const nodes = components.map(([name, type, criticality, description]) => ({
    _id: seedId(key, 'component', name), ...createComponentBody.parse({ name, type, criticality, description }),
  }));
  const ids = new Map(nodes.map(({ name, _id }) => [name, _id]));
  const edges = dependencies.map(([source, target, description]) => ({
    _id: seedId(key, 'dependency', source, target),
    ...createDependencyBody.parse({ sourceComponentId: ids.get(source), targetComponentId: ids.get(target), description }),
  }));
  buildGraph(nodes, edges);
  return new Project({ _id: seedId(key), ...createProjectBody.parse({ name, description }), components: nodes, dependencies: edges });
}

export class SeedConflictError extends Error {}

function skipExisting(project, existing) {
  // Normal API edits preserve component IDs. With no matching IDs, ownership is ambiguous.
  const seedComponentIds = new Set(project.components.map(({ id }) => id));
  if (existing.components?.some(({ _id }) => seedComponentIds.has(String(_id)))) return 'Skipped';
  throw new SeedConflictError(`Project identifier conflict for ${project.name} (${project.id}). Existing project left intact.`);
}

async function insertDemo(project) {
  const existing = await Project.findById(project._id, { 'components._id': 1 }).lean();
  if (existing) return skipExisting(project, existing);
  try {
    await project.save();
    return 'Created';
  } catch (error) {
    if (error.code !== 11000) throw error;
    const winner = await Project.findById(project._id, { 'components._id': 1 }).lean();
    if (!winner) throw error;
    return skipExisting(project, winner);
  }
}

export async function seedDemoProjects(onResult) {
  const projects = demoFixtures.map(buildDemoProject);
  await Promise.all(projects.map((project) => project.validate()));
  for (const project of projects) {
    const status = await insertDemo(project);
    onResult({ status, name: project.name, id: project.id });
  }
}
