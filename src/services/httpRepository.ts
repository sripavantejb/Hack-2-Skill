import { z } from 'zod';
import { recoveryView } from '../domain/recovery';
import type { PrivateEvidence } from '../domain/recovery';
import { caseSummarySchema, itineraryStopSchema } from '../domain/schemas';
import type { CaseSummary, FoundReportInput, LostReportInput } from '../domain/types';
import { precinctSchema, snapshotSchema } from './caseSnapshot';
import { getCurrentIdToken } from './firebaseClient';
import { encodeEvidence } from './imageEvidence';
import type { Repository, RepositorySnapshot } from './repository';
import { ReportSubmissionError } from './reportSubmissionError';

const endpoint = '/api/cases';

async function authHeaders(extra?: HeadersInit): Promise<Headers> {
  const headers = new Headers(extra);
  const token = await getCurrentIdToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return headers;
}

async function caseFetch(options: RequestInit, timeout: number, path = endpoint): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const headers = await authHeaders(options.headers);
    return await fetch(path, { ...options, headers, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Discovers the same-origin case backend; static builds use the local demo instead. */
export async function discoverServerRepository(required = false): Promise<Repository | null> {
  let response: Response;
  try {
    response = await caseFetch({ headers: { Accept: 'application/json' } }, 3200);
  } catch {
    if (required) throw new ReportSubmissionError('The case service is temporarily unavailable.');
    return null;
  }
  if (!required && (response.status === 404 || !response.headers.get('content-type')?.includes('application/json'))) return null;
  if (response.status === 401) {
    return connect({ cases: [], matches: {}, events: [], alerts: [], matchCount: 0, webSearchEnabled: false });
  }
  if (!response.ok) throw new ReportSubmissionError('The case service is temporarily unavailable.');
  const initial = snapshotSchema.safeParse(await response.json());
  if (!initial.success) throw new ReportSubmissionError('The case service sent an invalid snapshot.');
  return connect(initial.data);
}

function connect(initial: RepositorySnapshot & { webSearchEnabled?: boolean }): Repository {
  let snapshot = initial;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let polling = false;
  const listeners = new Set<() => void>();

  function emit(): void { for (const listener of listeners) listener(); }

  async function refresh(): Promise<void> {
    const version = generation;
    const response = await caseFetch({ cache: 'no-store' }, 5000);
    if (response.status === 401) return;
    if (!response.ok) throw new Error('Case updates are unavailable.');
    const next = snapshotSchema.parse(await response.json());
    if (version !== generation) return;
    snapshot = next;
    emit();
  }

  function poll(): void {
    if (timer || polling || !listeners.size) return;
    const active = snapshot.cases.some(({ phase }) => phase === 'processing');
    timer = setTimeout(() => {
      timer = undefined;
      polling = true;
      void refresh().catch(() => {
        if (!snapshot.syncError) {
          snapshot = { ...snapshot, syncError: 'Live updates are temporarily unavailable. Reconnecting…' };
          emit();
        }
      }).finally(() => {
        polling = false;
        poll();
      });
    }, active ? 650 : 4500);
  }

  async function submit(draft: { kind: 'lost'; input: LostReportInput } | { kind: 'found'; input: FoundReportInput },
    file?: File, privateEvidence?: PrivateEvidence): Promise<CaseSummary> {
    const photo = file ? await encodeEvidence(file) : undefined;
    const response = await caseFetch({
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...draft, photo, privateEvidence }),
    }, 15_000);
    if (!response.ok) {
      if (response.status === 401) throw new ReportSubmissionError('Sign in with Google before filing a report.');
      if (response.status === 413) throw new ReportSubmissionError('The report photo is too large.');
      if (response.status === 422) {
        const body: unknown = await response.json();
        if (typeof body === 'object' && body && 'message' in body && typeof body.message === 'string') {
          throw new ReportSubmissionError(body.message.slice(0, 200));
        }
      }
      throw new ReportSubmissionError('We couldn’t file the report. Try again shortly.');
    }
    const item = caseSummarySchema.parse(await response.json());
    generation += 1;
    snapshot = { ...snapshot, cases: [item, ...snapshot.cases.filter((entry) => entry.id !== item.id)] };
    emit();
    if (timer) clearTimeout(timer);
    timer = undefined;
    poll();
    return item;
  }

  return {
    mode: 'server', webSearchEnabled: initial.webSearchEnabled,
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      poll();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && timer) { clearTimeout(timer); timer = undefined; }
      };
    },
    submitLost: (input, photo) => submit({ kind: 'lost', input }, photo),
    submitFound: (input, photo, evidence) => submit({ kind: 'found', input }, photo, evidence),
    recover: async (action) => {
      const response = await caseFetch({
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action),
      }, 10_000, '/api/recovery');
      if (!response.ok) {
        const error: unknown = await response.json();
        const message = typeof error === 'object' && error && 'message' in error && typeof error.message === 'string'
          ? error.message : 'Unable to update recovery.';
        throw new ReportSubmissionError(message);
      }
      const result = recoveryView.parse(await response.json());
      if (action.action !== 'status') {
        generation += 1;
        try { await refresh(); } catch { poll(); }
      }
      return result;
    },
    parseItinerary: async (notes) => {
      const response = await caseFetch({
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notes }),
      }, 10_000, '/api/itinerary');
      if (!response.ok) throw new ReportSubmissionError('Could not parse campus stops.');
      const body = z.object({ stops: z.array(itineraryStopSchema) }).parse(await response.json());
      return body.stops;
    },
    fetchPrecinct: async (testAdmin) => {
      const response = await caseFetch({
        headers: {
          Accept: 'application/json',
          ...(testAdmin ? { 'x-test-admin': 'true' } : {}),
        },
        cache: 'no-store',
      }, 10_000, '/api/precinct');
      if (!response.ok) {
        throw new ReportSubmissionError(response.status === 403 || response.status === 401
          ? 'Admin privileges (`admin` custom claim) are required to access Precinct operations.'
          : 'Precinct data is unavailable.');
      }
      return precinctSchema.parse(await response.json());
    },
  };
}
