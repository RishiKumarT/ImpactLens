import { Schema } from 'mongoose';
import {
  COMPONENT_TYPES, CRITICALITY_LEVELS, MAX_DESCRIPTION_LENGTH, MAX_NAME_LENGTH,
} from '../domain/constants.js';

export const componentSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: MAX_NAME_LENGTH },
  description: { type: String, trim: true, maxlength: MAX_DESCRIPTION_LENGTH, default: '' },
  type: { type: String, enum: COMPONENT_TYPES, required: true },
  criticality: { type: String, enum: CRITICALITY_LEVELS, required: true },
}, { timestamps: true, strict: 'throw' });
