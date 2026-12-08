import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import express from 'express';
import { z } from 'zod';
import { parseItinerary } from '../agents/itineraryAgent';
import { run as runWebSearch } from '../agents/webSearchAgent';
import { createGemini } from '../services/gemini';
import { createApp } from './app';
import { createCaseService } from './caseService';
import { createMemoryStore } from './caseStore';
import { resolveModels } from './config/models';
import { loadSecret } from './config/secrets';
import { initFirebaseAdmin } from './firebaseAdmin';
import { createFakeGemini } from './fakeGemini';
import { createFirestoreStore } from './firestoreStore';
import { log } from './logger';
import { createCloudImageStorage, createMemoryImageStorage } from './storage';

if (existsSync('.env')) process.loadEnvFile('.env');

const configSchema = z.object({
  STORE: z.enum(['firestore', 'memory']).default('firestore'),
  TEST_MODE: z.enum(['true', 'false']).default('false'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  SHERLOST_HOST: z.string().default('0.0.0.0'),
  SHERLOST_ORIGIN: z.string().url().optional(),
  SHERLOST_MAP_TILE_ORIGIN: z.string().url().regex(/^https:\/\/[A-Za-z0-9.:-]+$/).default('https://tile.openstreetmap.org'),
  SHERLOST_MAP_SEARCH_ORIGIN: z.string().url().regex(/^https:\/\/[A-Za-z0-9.:-]+$/).default('https://photon.komoot.io'),
});

const env = configSchema.parse(process.env);
const onVercel = process.env.VERCEL === '1';
const testMode = env.TEST_MODE === 'true';
const useFirestore = !onVercel && !testMode && env.STORE === 'firestore';
const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
const origin = env.SHERLOST_ORIGIN ?? (vercelHost ? `https://${vercelHost}` : `http://127.0.0.1:${env.PORT}`);
if (new URL(origin).origin !== origin) throw new Error('Configure SHERLOST_ORIGIN without a trailing slash or path.');

const models = resolveModels();
const [geminiApiKey, sessionSecretRaw, adminKey, serviceAccountJson] = await Promise.all([
  loadSecret('GEMINI_API_KEY'),
  loadSecret('SESSION_SECRET'),
  loadSecret('ADMIN_KEY'),
  loadSecret('FIREBASE_SERVICE_ACCOUNT'),
]);

const firebase = useFirestore ? initFirebaseAdmin({ serviceAccountJson }) : undefined;
const store = useFirestore && firebase ? createFirestoreStore(firebase.firestore) : createMemoryStore();
const imageStorage = useFirestore && firebase ? createCloudImageStorage(firebase.storage) : createMemoryImageStorage();
const initial = await store.load();
if (testMode) log('WARNING', 'TEST_MODE is enabled. Cases stay in memory and must not be used in production.');

const liveGemini = process.env.E2E_FAKE_GEMINI === 'true' || !geminiApiKey ? undefined : createGemini({
  apiKey: geminiApiKey,
  model: models.REASONING_MODEL,
  lightModel: models.LIGHT_MODEL,
  embeddingModel: models.EMBEDDING_MODEL,
  embeddingFallbackModel: models.EMBEDDING_FALLBACK_MODEL,
});
const gemini = process.env.E2E_FAKE_GEMINI === 'true' ? createFakeGemini() : liveGemini;

const service = createCaseService(gemini, Date.now, { store, imageStorage, initial });
const cookieSecret = sessionSecretRaw ? Buffer.from(sessionSecretRaw, 'utf8') : randomBytes(32);

const app = createApp({
  service,
  origin,
  cookieSecret,
  ...(adminKey ? { adminKey } : {}),
  storeKind: store.kind,
  storageKind: imageStorage.kind,
  geminiEnabled: Boolean(gemini),
  search: liveGemini ? (query) => runWebSearch(liveGemini, query) : undefined,
  parseItinerary: (notes) => parseItinerary(notes, gemini),
  mapTileOrigin: env.SHERLOST_MAP_TILE_ORIGIN,
  mapSearchOrigin: env.SHERLOST_MAP_SEARCH_ORIGIN,
  skipRateLimit: testMode,
});

const indexHtml = (await readFile(join('dist', 'index.html'), 'utf8'))
  .replace('</head>', '<meta name="sherlost-server" content="1" /></head>');

app.use('/assets', express.static(join('dist', 'assets'), { maxAge: '365d', immutable: true }));
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    next();
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(indexHtml);
});

if (!onVercel) {
  const server = app.listen(env.PORT, env.SHERLOST_HOST, () => {
    log('INFO', 'Sherlost server started', {
      origin,
      port: env.PORT,
      store: store.kind,
      storage: imageStorage.kind,
      gemini: Boolean(gemini),
      auth: 'session',
    });
  });
  const shutdown = (): void => {
    server.close(() => {
      void store.close().finally(() => process.exit(0));
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

export default app;
