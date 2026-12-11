import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';

const clientOrigin = 'http://127.0.0.1:5173';

describe('GET /api/health', () => {
  it('reports an available database after a successful ping', async () => {
    const pingDatabase = vi.fn().mockResolvedValue(undefined);
    const app = createApp({ clientOrigin, pingDatabase });

    await request(app).get('/api/health')
      .expect(200, { status: 'ok', mongodb: 'connected' })
      .expect('Cache-Control', 'no-store');
    expect(pingDatabase).toHaveBeenCalledOnce();
  });

  it('returns a safe 503 when MongoDB cannot answer', async () => {
    const pingDatabase = vi.fn().mockRejectedValue(new Error('internal database details'));
    const app = createApp({ clientOrigin, pingDatabase });

    await request(app).get('/api/health')
      .expect(503, { status: 'unavailable', mongodb: 'disconnected' });
  });

  it('allows the configured React origin', async () => {
    const app = createApp({ clientOrigin, pingDatabase: vi.fn() });

    await request(app).get('/api/health').set('Origin', clientOrigin)
      .expect('Access-Control-Allow-Origin', clientOrigin);
  });

  it('omits the CORS grant for a different origin', async () => {
    const app = createApp({ clientOrigin, pingDatabase: vi.fn() });
    const response = await request(app).get('/api/health').set('Origin', 'https://example.com');

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});
