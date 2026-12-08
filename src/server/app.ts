import { randomBytes } from 'node:crypto';
import compression from 'compression';
import cors from 'cors';
import express from 'express';
import type { Express, RequestHandler } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import helmet from 'helmet';
import type { ItineraryStop } from '../domain/types';
import type { WebSearchResult } from '../domain/webSearch';
import type { CaseService } from './caseService';
import { readPublicClientConfig } from './config/clientConfig';
import { createAuthMiddleware, secretEquals } from './middleware/auth';
import type { RequestWithUser } from './middleware/auth';
import { errorHandler } from './middleware/errorHandler';
import { createCasesRouter } from './routes/cases';
import { createItineraryRouter } from './routes/itinerary';
import { createPrecinctRouter } from './routes/precinct';
import { createRecoveryRouter } from './routes/recovery';
import { createSearchRouter } from './routes/search';

export interface AppOptions {
  readonly service: CaseService;
  readonly origin: string;
  readonly cookieSecret?: Buffer;
  readonly adminKey?: string;
  readonly storeKind?: 'memory' | 'firestore';
  readonly storageKind?: 'memory' | 'gcs';
  readonly geminiEnabled?: boolean;
  readonly search?: (query: string) => Promise<WebSearchResult>;
  readonly parseItinerary?: (notes: string) => Promise<ItineraryStop[]>;
  readonly mapTileOrigin?: string;
  readonly mapSearchOrigin?: string;
  readonly skipRateLimit?: boolean;
}

/** Assembles the hardened Express application with security headers, CORS, Auth, and API routes. */
export function createApp(options: AppOptions): Express {
  const app = express();
  const tileOrigin = options.mapTileOrigin ?? 'https://tile.openstreetmap.org';
  const searchOrigin = options.mapSearchOrigin ?? 'https://photon.komoot.io';
  app.disable('x-powered-by');
  app.use(compression());
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        scriptSrc: ["'self'", 'https://maps.googleapis.com', 'https://maps.gstatic.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:', tileOrigin, 'https://storage.googleapis.com',
          'https://*.googleapis.com', 'https://*.gstatic.com', 'https://*.google.com', 'https://*.googleusercontent.com'],
        connectSrc: ["'self'", searchOrigin, 'https://*.googleapis.com', 'https://*.gstatic.com', 'https://*.google.com'],
        workerSrc: ['blob:'],
        frameSrc: ["'self'", 'https://*.google.com'],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }));
  app.use(cors({
    origin: options.origin,
    credentials: true,
    methods: ['GET', 'POST', 'HEAD'],
  }));
  app.use((_, res, next) => {
    res.setHeader('Permissions-Policy', 'geolocation=(self)');
    next();
  });
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE') {
      const originHeader = req.headers.origin;
      const referer = Array.isArray(req.headers.referer) ? req.headers.referer[0] : req.headers.referer;
      let refererOrigin = '';
      if (referer) {
        try { refererOrigin = new URL(referer).origin; } catch { refererOrigin = 'invalid'; }
      }
      const forwarded = req.headers['x-forwarded-host'];
      const rawHost = (Array.isArray(forwarded) ? forwarded.join(',') : forwarded) || req.headers.host || '';
      const host = rawHost.split(',')[0]?.trim().replace(/:\d+$/, '') ?? '';
      const hostOf = (value: string): string => {
        try { return new URL(value).host.replace(/:\d+$/, ''); } catch { return ''; }
      };
      const originAllowed = !originHeader || originHeader === options.origin || hostOf(originHeader) === host;
      const refererAllowed = !refererOrigin || refererOrigin === options.origin || hostOf(refererOrigin) === host;
      if (!originAllowed || !refererAllowed) {
        res.status(403).json({ message: 'Cross-origin write rejected.' });
        return;
      }
    }
    next();
  });
  app.use('/api', express.json({ limit: '7mb' }));

  const noopLimit: RequestHandler = (_req, _res, next) => next();
  const makeLimiter = (max: number): RequestHandler => options.skipRateLimit ? noopLimit : rateLimit({
    windowMs: 60_000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many requests. Try again shortly.' },
    keyGenerator: (req) => {
      const session = (req as RequestWithUser).user?.uid ?? 'none';
      return `${ipKeyGenerator(req.ip ?? '127.0.0.1')}:${session}`;
    },
  });

  const { attachUser, requireAuth } = createAuthMiddleware({
    cookieSecret: options.cookieSecret ?? randomBytes(32),
    secureCookie: process.env.NODE_ENV === 'production',
  });
  const requireAdminKey: RequestHandler = (req, res, next) => {
    const header = req.headers['x-admin-key'];
    const provided = Array.isArray(header) ? header[0] : header;
    if (!options.adminKey || !provided || !secretEquals(provided, options.adminKey)) {
      res.status(403).json({ message: 'Admin key required.' });
      return;
    }
    next();
  };

  app.get('/api/client-config', (_req, res) => {
    res.json(readPublicClientConfig());
  });
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      store: options.storeKind ?? 'memory',
      storage: options.storageKind ?? 'memory',
      gemini: options.geminiEnabled ?? false,
      auth: 'session',
    });
  });

  app.use('/api', attachUser);
  app.use('/api', createCasesRouter({
    service: options.service,
    requireAuth,
    submitLimiter: makeLimiter(15),
    webSearchEnabled: Boolean(options.search),
  }));
  app.use('/api', createRecoveryRouter({
    service: options.service,
    requireAuth,
    claimLimiter: makeLimiter(20),
  }));
  app.use('/api', createItineraryRouter({
    parseItinerary: options.parseItinerary,
    requireAuth,
    itineraryLimiter: makeLimiter(15),
  }));
  app.use('/api', createSearchRouter({
    search: options.search,
    requireAuth,
    searchLimiter: makeLimiter(15),
  }));
  app.use('/api', createPrecinctRouter({
    service: options.service,
    requireAdminKey,
  }));

  app.use('/api', (_req, res) => {
    res.status(404).json({ message: 'Endpoint unavailable.' });
  });
  app.use(errorHandler);
  return app;
}
