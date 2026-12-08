// @vitest-environment node
import request from 'supertest';
import { afterEach, expect, it } from 'vitest';
import { publicClientConfigSchema } from '../src/domain/clientConfig';
import { createApp } from '../src/server/app';
import { readPublicClientConfig } from '../src/server/config/clientConfig';
import { createCaseService } from '../src/server/caseService';

const keys = [
  'GEMINI_API_KEY', 'FIREBASE_SERVICE_ACCOUNT', 'SHERLOST_COOKIE_SECRET',
  'FIREBASE_WEB_API_KEY', 'FIREBASE_AUTH_DOMAIN', 'FIREBASE_PROJECT_ID', 'FIREBASE_APP_ID',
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

it('returns only public Firebase and Maps settings and never server secrets', async () => {
  process.env.GEMINI_API_KEY = 'gemini-secret-value';
  process.env.FIREBASE_SERVICE_ACCOUNT = '{"private_key":"secret-private-key","client_email":"admin@iam"}';
  process.env.SHERLOST_COOKIE_SECRET = 'cookie-secret-value';
  process.env.FIREBASE_WEB_API_KEY = 'publicWebApiKeyValue123456';
  process.env.FIREBASE_AUTH_DOMAIN = 'sherlost.firebaseapp.com';
  process.env.FIREBASE_PROJECT_ID = 'sherlost-public';
  process.env.FIREBASE_APP_ID = '1:1234567890:web:abcdef';
  process.env.MAP_PROVIDER = 'google';
  process.env.GOOGLE_MAPS_BROWSER_KEY = 'mapsBrowserKeyValue12345678';

  const app = createApp({
    service: createCaseService(undefined, () => Date.UTC(2026, 11, 8, 10)),
    origin: 'https://sherlost.test',
    testMode: true,
    skipRateLimit: true,
  });
  const response = await request(app).get('/api/client-config');
  expect(response.status).toBe(200);
  const body = publicClientConfigSchema.parse(response.body);
  const serialized = JSON.stringify(body);
  expect(serialized).not.toMatch(/gemini-secret-value|secret-private-key|cookie-secret-value|private_key|client_email/);
  expect(body.firebase).toEqual({
    apiKey: 'publicWebApiKeyValue123456',
    authDomain: 'sherlost.firebaseapp.com',
    projectId: 'sherlost-public',
    appId: '1:1234567890:web:abcdef',
  });
  expect(body.maps).toEqual({ provider: 'google', browserKey: 'mapsBrowserKeyValue12345678' });
  expect(Object.keys(body).sort()).toEqual(['firebase', 'maps']);
  expect(Object.keys(readPublicClientConfig()).sort()).toEqual(['firebase', 'maps']);
});
