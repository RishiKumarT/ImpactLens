import { Types } from 'mongoose';
import { afterEach, expect, it, vi } from 'vitest';
import { Project } from '../src/models/project.js';
import { createComponent } from '../src/services/components.js';
import { createDependency } from '../src/services/dependencies.js';

const projectId = new Types.ObjectId().toHexString();

afterEach(() => vi.restoreAllMocks());

function observeMiss(snapshot) {
  const update = vi.spyOn(Project, 'findOneAndUpdate').mockReturnValue({ lean: vi.fn().mockResolvedValue(null) });
  const read = vi.spyOn(Project, 'findById').mockReturnValue({ lean: vi.fn().mockResolvedValue(snapshot) });
  const otherWrites = ['create', 'updateOne', 'updateMany', 'replaceOne', 'bulkWrite', 'insertMany']
    .map((method) => vi.spyOn(Project, method).mockImplementation(() => { throw new Error('Unexpected write'); }));
  return (field, expected) => {
    expect(update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ _id: projectId }), {
      $push: { [field]: expect.objectContaining(expected) },
    }, expect.objectContaining({ upsert: false, runValidators: true }));
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0][0]).toBe(projectId);
    expect(update.mock.invocationCallOrder[0]).toBeLessThan(read.mock.invocationCallOrder[0]);
    for (const write of otherWrites) expect(write).not.toHaveBeenCalled();
  };
}

it('reports a dependency write conflict when the duplicate disappeared before diagnosis', async () => {
  const source = new Types.ObjectId();
  const target = new Types.ObjectId();
  const verify = observeMiss({ components: [{ _id: source }, { _id: target }], dependencies: [] });
  await expect(createDependency(projectId, { sourceComponentId: String(source), targetComponentId: String(target) }))
    .rejects.toMatchObject({ status: 409, code: 'GRAPH_WRITE_CONFLICT' });
  verify('dependencies', { sourceComponentId: source, targetComponentId: target });
});

it('reports a component write conflict when capacity became available before diagnosis', async () => {
  const verify = observeMiss({ components: [] });
  const payload = { name: 'Service', type: 'MICROSERVICE', criticality: 'HIGH' };
  await expect(createComponent(projectId, payload)).rejects.toMatchObject({ status: 409, code: 'GRAPH_WRITE_CONFLICT' });
  verify('components', payload);
});
