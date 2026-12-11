import { describe, expect, it } from 'vitest';
import { readConfig } from '../src/config/env.js';

describe('startup configuration', () => {
  it('uses loopback defaults for a local MongoDB URI', () => {
    const env = { MONGODB_URI: 'mongodb://127.0.0.1:27017/impactlens' };

    expect(readConfig(env)).toEqual({
      ...env,
      PORT: 3000,
      CLIENT_ORIGIN: 'http://127.0.0.1:5173',
    });
  });

  it('accepts the SRV scheme and custom settings', () => {
    const env = {
      MONGODB_URI: 'mongodb+srv://cluster.example.com/impactlens',
      CLIENT_ORIGIN: 'https://example.com/',
      PORT: '4000',
    };

    expect(readConfig(env)).toEqual({
      MONGODB_URI: env.MONGODB_URI,
      CLIENT_ORIGIN: 'https://example.com',
      PORT: 4000,
    });
  });

  it('rejects missing or invalid settings without including their values', () => {
    expect(() => readConfig({})).toThrow('MONGODB_URI');
    expect(() => readConfig({ PORT: '0', MONGODB_URI: 'private text' }))
      .toThrow(/^Invalid or missing environment settings: PORT, MONGODB_URI$/);
  });
});
