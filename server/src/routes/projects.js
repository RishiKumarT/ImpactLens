import { Router } from 'express';
import * as analysis from '../controllers/analysis.js';
import * as projects from '../controllers/projects.js';
import { validate } from '../middleware/validate.js';
import { componentParams } from '../validators/graph.js';
import { createProjectBody, projectParams, updateProjectBody } from '../validators/project.js';
import { componentRouter } from './components.js';
import { dependencyRouter } from './dependencies.js';

export const projectRouter = Router();

projectRouter.use('/:projectId/components', componentRouter);
projectRouter.use('/:projectId/dependencies', dependencyRouter);

projectRouter.get('/:projectId/graph', validate('params', projectParams), analysis.getGraph);
projectRouter.get('/:projectId/analysis/cycles', validate('params', projectParams), analysis.getCycles);
projectRouter.get('/:projectId/analysis/impact/:componentId', validate('params', componentParams), analysis.getImpact);

projectRouter.route('/')
  .get(projects.listProjects)
  .post(validate('body', createProjectBody), projects.createProject);

projectRouter.route('/:projectId')
  .all(validate('params', projectParams))
  .get(projects.getProject)
  .patch(validate('body', updateProjectBody), projects.updateProject)
  .delete(projects.deleteProject);
