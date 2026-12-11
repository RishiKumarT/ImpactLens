import { z } from 'zod';
import { descriptionField, nameField, objectIdField } from './fields.js';

export const createProjectBody = z.strictObject({
  name: nameField,
  description: descriptionField,
});

export const updateProjectBody = createProjectBody.partial().refine(
  (body) => Object.keys(body).length > 0,
  'Provide at least one project metadata field.',
);

export const projectParams = z.strictObject({
  projectId: objectIdField,
});
