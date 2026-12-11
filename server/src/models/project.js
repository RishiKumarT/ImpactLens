import { model, Schema } from 'mongoose';
import {
  MAX_COMPONENTS, MAX_DEPENDENCIES, MAX_DESCRIPTION_LENGTH, MAX_NAME_LENGTH,
} from '../domain/constants.js';
import { componentSchema } from './component.js';
import { dependencySchema } from './dependency.js';

const projectSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: MAX_NAME_LENGTH },
  description: { type: String, trim: true, maxlength: MAX_DESCRIPTION_LENGTH, default: '' },
  components: {
    type: [componentSchema],
    default: [],
    required: true,
    validate: {
      validator: (components) => components.length <= MAX_COMPONENTS,
      message: `A project may contain at most ${MAX_COMPONENTS} components.`,
    },
  },
  dependencies: {
    type: [dependencySchema],
    default: [],
    required: true,
    validate: {
      validator: (dependencies) => dependencies.length <= MAX_DEPENDENCIES,
      message: `A project may contain at most ${MAX_DEPENDENCIES} dependencies.`,
    },
  },
}, { collection: 'projects', timestamps: true, strict: 'throw', versionKey: false });

export const Project = model('Project', projectSchema);
