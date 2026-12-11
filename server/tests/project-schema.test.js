import mongoose from 'mongoose';
import { expect, it } from 'vitest';
import {
  MAX_COMPONENTS, MAX_DEPENDENCIES, MAX_DESCRIPTION_LENGTH, MAX_NAME_LENGTH,
} from '../src/domain/constants.js';
import { Project } from '../src/models/project.js';

it('validates metadata, embedded component enums and dependency endpoint types', async () => {
  const project = new Project({
    name: ' ',
    description: 'x'.repeat(MAX_DESCRIPTION_LENGTH + 1),
    components: [{ name: 'x'.repeat(MAX_NAME_LENGTH + 1), type: 'INVALID', criticality: 'INVALID' }],
    dependencies: [{ sourceComponentId: 'not-an-object-id' }],
  });

  await expect(project.validate()).rejects.toMatchObject({ errors: {
    name: expect.any(Error), description: expect.any(Error),
    'components.0.name': expect.any(Error), 'components.0.type': expect.any(Error),
    'components.0.criticality': expect.any(Error), 'dependencies.0.sourceComponentId': expect.any(Error),
    'dependencies.0.targetComponentId': expect.any(Error),
  } });
});

it('rejects oversized embedded arrays on full-document validation', async () => {
  const id = new mongoose.Types.ObjectId();
  const project = new Project({
    name: 'Too many entries',
    components: Array.from({ length: MAX_COMPONENTS + 1 }, () => ({
      name: 'API', type: 'MICROSERVICE', criticality: 'HIGH',
    })),
    dependencies: Array.from({ length: MAX_DEPENDENCIES + 1 }, () => ({
      sourceComponentId: id, targetComponentId: new mongoose.Types.ObjectId(),
    })),
  });

  await expect(project.validate()).rejects.toMatchObject({ errors: {
    components: expect.any(Error), dependencies: expect.any(Error),
  } });
});
