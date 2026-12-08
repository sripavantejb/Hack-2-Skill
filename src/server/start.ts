import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename, extname, join } from 'node:path';
import { z } from 'zod';
import { run as runWebSearch } from '../agents/webSearchAgent';
import { createGemini } from '../services/gemini';
import { createCaseApi } from './caseApi';
import { createCaseService } from './caseService';

if (existsSync('.env')) process.loadEnvFile('.env');

const configuration = z.object({
  GEMINI_API_KEY: z.string().trim().optional(),
  GEMINI_MODEL: z.string().regex(/^gemini-[\w.-]+$/).default('gemini-3.8-flash'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4173),
  SHERLOST_HOST: z.string().default('127.0.0.1'),
  SHERLOST_ORIGIN: z.string().url().optional(),
  SHERLOST_MAP_TILE_ORIGIN: z.string().url().regex(/^https:\/\/[A-Za-z0-9.:-]+$/).default('https://tile.openstreetmap.org'),
  SHERLOST_MAP_SEARCH_ORIGIN: z.string().url().regex(/^https:\/\/[A-Za-z0-9.:-]+$/).default('https://photon.komoot.io'),
}).safeParse(process.env);

if (!configuration.success) {
  process.stderr.write('Use valid values for the optional Sherlost server settings.\n');
  process.exit(1);
}
const env = configuration.data;
const origin = env.SHERLOST_ORIGIN ?? `http://127.0.0.1:${env.PORT}`;
if (new URL(origin).origin !== origin) throw new Error('Configure SHERLOST_ORIGIN without a trailing slash or path.');
const app = (await readFile(join('dist', 'index.html'), 'utf8'))
  .replace('</head>', '<meta name="sherlost-server" content="1" /></head>');
const gemini = env.GEMINI_API_KEY ? createGemini({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL }) : undefined;
const api = createCaseApi(createCaseService(gemini), randomBytes(32), origin,
  gemini ? (query) => runWebSearch(gemini, query) : undefined);

function toRequest(request: IncomingMessage, pathname: string): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (typeof value === 'string') headers.set(name, value);
    else if (value) for (const entry of value) headers.append(name, entry);
  }
  const init: RequestInit & { duplex?: 'half' } = { method: request.method ?? 'GET', headers };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const source: AsyncIterator<Uint8Array> = request[Symbol.asyncIterator]();
    init.duplex = 'half';
    init.body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const item = await source.next();
        if (item.done) controller.close();
        else controller.enqueue(item.value);
      },
      async cancel() { await source.return?.(); },
    });
  }
  return new Request(new URL(pathname, origin), init);
}

const contentTypes: Readonly<Record<string, string>> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

async function route(request: IncomingMessage, response: ServerResponse): Promise<void> {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.setHeader('Permissions-Policy', 'geolocation=(self)');
  if (!request.url?.startsWith('/') || request.url.startsWith('//')) {
    response.writeHead(400).end();
    return;
  }
  const pathname = new URL(request.url, origin).pathname;
  if (pathname.startsWith('/api/')) {
    const result = await api(toRequest(request, pathname));
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  response.setHeader('Content-Security-Policy', [
    "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    "script-src 'self' https://maps.googleapis.com https://maps.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    `img-src 'self' data: blob: ${env.SHERLOST_MAP_TILE_ORIGIN} https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.googleusercontent.com`,
    `connect-src 'self' ${env.SHERLOST_MAP_SEARCH_ORIGIN} https://*.googleapis.com https://*.gstatic.com https://*.google.com`,
    "worker-src blob:; frame-src 'self' https://*.google.com",
  ].join('; '));
  if (pathname.startsWith('/assets/')) {
    const file = basename(pathname);
    const type = contentTypes[extname(file)];
    if (!type || !/^[A-Za-z0-9_-]+\.(js|css|svg|png)$/.test(file)) {
      response.writeHead(404).end();
      return;
    }
    const data = await readFile(join('dist', 'assets', file)).catch(() => null);
    if (!data) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable' });
    response.end(request.method === 'HEAD' ? undefined : data);
    return;
  }
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(request.method === 'HEAD' ? undefined : app);
}

createServer({ requestTimeout: 20_000, headersTimeout: 10_000 }, (request, response) => {
  void route(request, response).catch(() => {
    if (!response.headersSent) response.writeHead(500).end('The case service is temporarily unavailable.');
    else response.end();
  });
}).on('error', (error: NodeJS.ErrnoException) => {
  process.stderr.write(`Sherlost could not open its server port (${error.code ?? 'unknown error'}).\n`);
  process.exitCode = 1;
}).listen(env.PORT, env.SHERLOST_HOST, () => {
  process.stdout.write(`Sherlost case service listening on ${origin}\n`);
});
