import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { recoveryView } from '../domain/recovery';
import { webSearchInput, webSearchResult } from '../domain/webSearch';
import type { WebSearchResult } from '../domain/webSearch';
import { searchLimiter } from './searchLimiter';
import type { CaseService } from './caseService';
import { ReportSubmissionError } from '../services/reportSubmissionError';

const COOKIE = 'sherlost-session';
const JSON_LIMIT = 7 * 1024 * 1024;
const safeHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

class BodyLimitError extends Error {}

/** Provides same-origin HTTP endpoints with bounded bodies and signed participant sessions. */
export function createCaseApi(service: CaseService, secret: Buffer, origin: string,
  search?: (query: string) => Promise<WebSearchResult>,
): (request: Request) => Promise<Response> {
  const allowSearch = searchLimiter();
  const digest = (id: string): Buffer => createHmac('sha256', secret).update(id).digest();

  return async (request) => {
    const { pathname } = new URL(request.url);
    const session = request.headers.get('cookie')?.split(';').map((value) => value.trim())
      .find((value) => value.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    const parts = session?.match(/^([a-f0-9-]{36})\.([a-f0-9]{64})$/);
    const previous = parts?.[1];
    const signature = parts?.[2];
    const verified = previous && signature && timingSafeEqual(digest(previous), Buffer.from(signature, 'hex'));
    const viewer = verified && previous ? previous : randomUUID();
    const headers = new Headers(safeHeaders);
    if (!verified) {
      const secure = origin.startsWith('https:') ? '; Secure' : '';
      headers.append('Set-Cookie', `${COOKIE}=${viewer}.${digest(viewer).toString('hex')}; Path=/; HttpOnly; SameSite=Strict${secure}`);
    }
    const json = (value: unknown, status = 200): Response => Response.json(value, { status, headers });

    if (request.method === 'GET' && pathname === '/api/cases') return json({ ...service.snapshot(viewer), webSearchEnabled: Boolean(search) });
    if (request.method === 'POST' && pathname === '/api/recovery') {
      if (request.headers.get('origin') !== origin || !verified) return json({ message: 'Open your case before continuing.' }, 403);
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) return json({ message: 'Send a recovery request.' }, 415);
      try {
        return json(recoveryView.parse(await service.recover(viewer, await readBody(request, 4096))));
      } catch (error) {
        if (error instanceof BodyLimitError) return json({ message: 'The recovery request is too large.' }, 413);
        if (error instanceof SyntaxError) return json({ message: 'The recovery request could not be read.' }, 400);
        if (error instanceof ReportSubmissionError) return json({ message: error.message }, 422);
        return json({ message: 'Recovery is temporarily unavailable.' }, 500);
      }
    }
    if (request.method === 'POST' && pathname === '/api/web-search') {
      if (!search) return json({ message: 'In-app search is unavailable.' }, 503);
      if (request.headers.get('origin') !== origin || !verified) return json({ message: 'Open the case desk before searching.' }, 403);
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) return json({ message: 'Send a search query.' }, 415);
      try {
        const input = webSearchInput.safeParse(await readBody(request, 1024));
        if (!input.success) return json({ message: 'Enter a query between 3 and 180 characters.' }, 422);
        if (!allowSearch(viewer)) return json({ message: 'Search is busy. Try again shortly.' }, 429);
        return json(webSearchResult.parse(await search(input.data.query)));
      } catch (error) {
        if (error instanceof BodyLimitError) return json({ message: 'The query is too long.' }, 413);
        if (error instanceof SyntaxError) return json({ message: 'The query could not be read.' }, 400);
        return json({ message: 'Search could not find sources. You can continue on Google.' }, 502);
      }
    }
    if (request.method === 'POST' && pathname === '/api/cases') {
      if (request.headers.get('origin') !== origin || !verified) return json({ message: 'Open the case desk before filing a report.' }, 403);
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
        return json({ message: 'Send a report using the intake form.' }, 415);
      }
      try {
        return json(service.submit(viewer, await readBody(request)), 202);
      } catch (error) {
        if (error instanceof BodyLimitError) return json({ message: 'The report photo is too large.' }, 413);
        if (error instanceof SyntaxError) return json({ message: 'The report could not be read.' }, 400);
        if (error instanceof ReportSubmissionError) return json({ message: error.message }, 422);
        return json({ message: 'We couldn’t file the report. Try again shortly.' }, 500);
      }
    }
    const evidence = /^\/api\/evidence\/([a-z0-9-]{1,80})$/.exec(pathname)?.[1];
    if (request.method === 'GET' && evidence) {
      const image = service.publicEvidence(evidence);
      if (!image) return json({ message: 'Evidence is unavailable.' }, 404);
      headers.set('Content-Type', 'image/png');
      headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
      return new Response(new Uint8Array(image), { headers });
    }
    return json({ message: 'Endpoint unavailable.' }, 404);
  };
}

async function readBody(request: Request, limit = JSON_LIMIT): Promise<unknown> {
  if (Number(request.headers.get('content-length') ?? 0) > limit) throw new BodyLimitError();
  if (!request.body) throw new SyntaxError('Missing request body.');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new BodyLimitError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks, length).toString('utf8')) as unknown;
}
