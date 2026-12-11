import { Router } from 'express';
import * as components from '../controllers/components.js';
import { validate } from '../middleware/validate.js';
import { componentParams, createComponentBody, updateComponentBody } from '../validators/graph.js';
import { projectParams } from '../validators/project.js';

export const componentRouter = Router({ mergeParams: true });

componentRouter.route('/')
  .all(validate('params', projectParams))
  .get(components.listComponents)
  .post(validate('body', createComponentBody), components.createComponent);

componentRouter.route('/:componentId')
  .all(validate('params', componentParams))
  .get(components.getComponent)
  .patch(validate('body', updateComponentBody), components.updateComponent)
  .delete(components.deleteComponent);
