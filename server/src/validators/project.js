import { z } from 'zod';
import { MAX_DESCRIPTION_LENGTH, MAX_NAME_LENGTH } from '../domain/constants.js';

export const createProjectBody = z.strictObject({
  name: z.string().trim().min(1).max(MAX_NAME_LENGTH),
  description: z.string().trim().max(MAX_DESCRIPTION_LENGTH).optional(),
});

export const updateProjectBody = createProjectBody.partial().refine(
  (body) => Object.keys(body).length > 0,
  'Provide at least one project metadata field.',
);

export const projectParams = z.strictObject({
  projectId: z.string().refine(
    (value) => value.length === 24 && !/[^0-9a-f]/i.test(value),
    'Expected a MongoDB ObjectId.',
  ),
});
