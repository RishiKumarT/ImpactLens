import { Schema } from 'mongoose';
import { MAX_DESCRIPTION_LENGTH } from '../domain/constants.js';

export const dependencySchema = new Schema({
  sourceComponentId: { type: Schema.Types.ObjectId, required: true },
  targetComponentId: { type: Schema.Types.ObjectId, required: true },
  description: { type: String, trim: true, maxlength: MAX_DESCRIPTION_LENGTH, default: '' },
}, { timestamps: true, strict: 'throw' });
