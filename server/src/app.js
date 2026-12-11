import cors from 'cors';
import express from 'express';
import { handleError, notFound } from './middleware/errors.js';
import { projectRouter } from './routes/projects.js';

export function createApp({ clientOrigin, pingDatabase }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: [clientOrigin] }));

  app.get('/api/health', async (_request, response) => {
    response.set('Cache-Control', 'no-store');

    try {
      await pingDatabase();
      response.json({ status: 'ok', mongodb: 'connected' });
    } catch {
      response.status(503).json({ status: 'unavailable', mongodb: 'disconnected' });
    }
  });

  app.use('/api/projects', express.json({ limit: 16 * 1024 }), projectRouter);
  app.use(notFound);
  app.use(handleError);

  return app;
}
