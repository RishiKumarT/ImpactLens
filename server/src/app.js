import cors from 'cors';
import express from 'express';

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

  return app;
}
