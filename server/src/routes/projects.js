import { Router } from 'express';
import * as projects from '../controllers/projects.js';
import { validate } from '../middleware/validate.js';
import { createProjectBody, projectParams, updateProjectBody } from '../validators/project.js';
import { componentRouter } from './components.js';
import { dependencyRouter } from './dependencies.js';

export const projectRouter = Router();

projectRouter.use('/:projectId/components', componentRouter);
projectRouter.use('/:projectId/dependencies', dependencyRouter);

projectRouter.route('/')
  .get(projects.listProjects)
  .post(validate('body', createProjectBody), projects.createProject);

projectRouter.route('/:projectId')
  .all(validate('params', projectParams))
  .get(projects.getProject)
  .patch(validate('body', updateProjectBody), projects.updateProject)
  .delete(projects.deleteProject);
