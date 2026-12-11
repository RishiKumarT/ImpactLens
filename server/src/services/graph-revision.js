import { createHash } from 'node:crypto';

function normalizedId(value) {
  if (value == null) return null;
  const id = String(value);
  return /^[0-9a-f]{24}$/i.test(id) ? id.toLowerCase() : id;
}

function timestamp(value) {
  return value instanceof Date ? value.toISOString() : value ?? null;
}

export function fingerprintGraph(components, dependencies) {
  // Fixed field positions and stored array order are part of the revision contract.
  const canonical = [
    'impactlens-graph-v1',
    components.map(({ _id, name, description, type, criticality, createdAt, updatedAt }) => [
      normalizedId(_id), name, description ?? null, type, criticality, timestamp(createdAt), timestamp(updatedAt),
    ]),
    dependencies.map(({ _id, sourceComponentId, targetComponentId, description, createdAt, updatedAt }) => [
      normalizedId(_id), normalizedId(sourceComponentId), normalizedId(targetComponentId),
      description ?? null, timestamp(createdAt), timestamp(updatedAt),
    ]),
  ];
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
