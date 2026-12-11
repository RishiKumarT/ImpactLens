import { z } from 'zod';
import { MAX_DESCRIPTION_LENGTH, MAX_NAME_LENGTH } from '../domain/constants.js';

export const nameField = z.string().trim().min(1).max(MAX_NAME_LENGTH);
export const descriptionField = z.string().trim().max(MAX_DESCRIPTION_LENGTH).optional();
export const objectIdField = z.string().refine(
  (value) => value.length === 24 && !/[^0-9a-f]/i.test(value),
  'Expected a MongoDB ObjectId.',
).transform((value) => value.toLowerCase());
