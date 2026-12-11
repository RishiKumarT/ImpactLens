import { z } from 'zod';
import { COMPONENT_TYPES, CRITICALITY_LEVELS } from '../domain/constants.js';
import { descriptionField, nameField, objectIdField } from './fields.js';
import { projectParams } from './project.js';

export const componentParams = projectParams.extend({ componentId: objectIdField });
export const dependencyParams = projectParams.extend({ dependencyId: objectIdField });

export const createComponentBody = z.strictObject({
  name: nameField,
  description: descriptionField,
  type: z.enum(COMPONENT_TYPES),
  criticality: z.enum(CRITICALITY_LEVELS),
});

export const updateComponentBody = createComponentBody.partial().refine(
  (body) => Object.keys(body).length > 0,
  'Provide at least one component metadata field.',
);

export const createDependencyBody = z.strictObject({
  sourceComponentId: objectIdField,
  targetComponentId: objectIdField,
  description: descriptionField,
});
