// @vitest-environment node
import request from 'supertest';
import { afterEach, expect, it } from 'vitest';
import { publicClientConfigSchema } from '../src/domain/clientConfig';
import { createApp } from '../src/server/app';
import { readPublicClientConfig } from '../src/server/config/clientConfig';
import { createCaseService } from '../src/server/caseService';

const keys = [
  'GEMINI_API_KEY', 'FIREBASE_SERVICE_ACCOUNT', 'SESSION_SECRET', 'ADMIN_KEY',
  'MAP_PROVIDER', 'GOOGLE_MAPS_BROWSER_KEY',
] as const;
const saved = new Map(keys.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of keys) {
    const previous = saved.get(key);
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
});

it('returns only the public Maps settings and never server secrets', async () => {
  process.env.GEMINI_API_KEY = 'gemini-secret-value';
  process.env.FIREBASE_SERVICE_ACCOUNT = '{"private_key":"secret-private-key","client_email":"admin@iam"}';
  process.env.SESSION_SECRET = 'session-secret-value';
  process.env.ADMIN_KEY = 'admin-key-value';
  process.env.MAP_PROVIDER = 'google';
  process.env.GOOGLE_MAPS_BROWSER_KEY = 'mapsBrowserKeyValue12345678';

  const app = createApp({
    service: createCaseService(undefined, () => Date.UTC(2026, 11, 8, 10)),
    origin: 'https://sherlost.test',
    skipRateLimit: true,
  });
  const response = await request(app).get('/api/client-config');
  expect(response.status).toBe(200);
  const body = publicClientConfigSchema.parse(response.body);
  const serialized = JSON.stringify(body);
  expect(serialized).not.toMatch(/gemini-secret-value|secret-private-key|session-secret-value|admin-key-value|private_key|client_email|apiKey|authDomain/);
  expect(body.maps).toEqual({ provider: 'google', browserKey: 'mapsBrowserKeyValue12345678' });
  expect(Object.keys(body)).toEqual(['maps']);
  expect(Object.keys(readPublicClientConfig())).toEqual(['maps']);
});
