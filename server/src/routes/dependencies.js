import { Router } from 'express';
import * as dependencies from '../controllers/dependencies.js';
import { validate } from '../middleware/validate.js';
import { createDependencyBody, dependencyParams } from '../validators/graph.js';
import { projectParams } from '../validators/project.js';

export const dependencyRouter = Router({ mergeParams: true });

dependencyRouter.route('/')
  .all(validate('params', projectParams))
  .get(dependencies.listDependencies)
  .post(validate('body', createDependencyBody), dependencies.createDependency);

dependencyRouter.delete('/:dependencyId', validate('params', dependencyParams), dependencies.deleteDependency);
