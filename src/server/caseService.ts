import { z } from 'zod';
import type { AttemptState } from '../domain/claimPolicy';
import { isOnCampus } from '../domain/campus';
import { privateEvidenceSchema } from '../domain/recovery';
import type { PrivateEvidence, RecoveryView } from '../domain/recovery';
import {
  caseEventSchema, foundReportInputSchema, foundReportSchema, lostReportInputSchema,
  lostReportSchema, matchSchema, notificationSchema,
} from '../domain/schemas';
import type {
  AuditEntry, CaseEvent, CaseSummary, FoundReport, LostReport, Match, Notification, Report,
} from '../domain/types';
import { coordinate } from '../agents/coordinator';
import type { CompletedInvestigation } from '../agents/coordinator';
import { coordinateIntake } from '../agents/localCoordinator';
import { run as localIntake } from '../agents/localIntake';
import { projectSnapshot } from '../services/caseProjection';
import { summarize } from '../services/caseSnapshot';
import type { Gemini } from '../services/gemini';
import { decodeEvidence, MAX_EVIDENCE_BYTES } from '../services/imageRedaction';
import { ReportSubmissionError } from '../services/reportSubmissionError';
import type { PrecinctData, RepositorySnapshot } from '../services/repository';
import { createRecoveryWorkflow } from '../services/recoveryWorkflow';
import { demoActor, seedReports } from '../services/seedReports';
import type { CaseStore, PersistedState, StoredApproval } from './caseStore';
import { createMemoryStore } from './caseStore';
import { createClueVault } from './clueVault';
import { buildPrecinctData } from './precinctService';
import type { ImageStorage } from './storage';
import { createMemoryImageStorage } from './storage';

const photo = z.string().min(1).max(Math.ceil(MAX_EVIDENCE_BYTES / 3) * 4).regex(/^[A-Za-z0-9+/]+={0,2}$/).optional();

function stripClientIdentity(body: unknown): unknown {
  if (typeof body !== 'object' || body === null) return body;
  const record = { ...(body as Record<string, unknown>) };
  delete record.reporterId;
  delete record.uid;
  delete record.ownerId;
  if (typeof record.input === 'object' && record.input !== null) {
    const input = { ...(record.input as Record<string, unknown>) };
    delete input.reporterId;
    delete input.uid;
    record.input = input;
  }
  return record;
}
export const submissionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('lost'), input: lostReportInputSchema, photo }).strict(),
  z.object({ kind: z.literal('found'), input: foundReportInputSchema, photo, privateEvidence: privateEvidenceSchema.optional() }).strict(),
]);

const REPORT_LIMIT = 200;
const QUEUE_LIMIT = 4;

export interface CaseService {
  snapshot(viewer: string): RepositorySnapshot;
  submit(viewer: string, body: unknown): CaseSummary;
  publicEvidence(id: string): Promise<{ bytes?: Buffer; signedUrl?: string }>;
  idle(): Promise<void>;
  recover(viewer: string, action: unknown): Promise<RecoveryView>;
  precinct(): Promise<PrecinctData>;
  markDonated(id: string): boolean;
}

/** Coordinates report intake, Cloud Storage evidence persistence, matching, and recovery state. */
export function createCaseService(
  gemini: Gemini | undefined,
  now: () => number = Date.now,
  options: { store?: CaseStore; imageStorage?: ImageStorage; initial?: PersistedState } = {},
): CaseService {
  const store = options.store ?? createMemoryStore();
  const imageStorage = options.imageStorage ?? createMemoryImageStorage();
  const records = new Map<string, Report>();
  const summaries = new Map<string, CaseSummary>();
  const matches: Match[] = [];
  const events: CaseEvent[] = [];
  const alerts: Notification[] = [];
  const auditLogs: AuditEntry[] = [];
  const vault = createClueVault();
  const claimEvidence = new Map<string, PrivateEvidence>();
  const attempts = new Map<string, AttemptState>();
  const approvals = new Map<string, StoredApproval>();
  let caseNumber = 43;
  let queued = 0;
  let queue = Promise.resolve();
  let insightCache: { count: number; text: string } | undefined;

  const trackWrite = (work: Promise<void>): void => {
    queue = queue.then(() => work).catch(() => undefined);
  };

  if (options.initial && options.initial.reports.length > 0) {
    for (const r of options.initial.reports) {
      records.set(r.id, r);
      caseNumber = Math.max(caseNumber, r.caseNumber + 1);
    }
    for (const s of options.initial.summaries) summaries.set(s.id, s);
    for (const clue of options.initial.clues) vault.store(clue.foundId, clue.items);
    for (const priv of options.initial.privateEvidence) claimEvidence.set(priv.foundId, priv.evidence);
    for (const att of options.initial.attempts) attempts.set(att.key, att.state);
    for (const app of options.initial.approvals) approvals.set(app.foundId, app);
    matches.push(...options.initial.matches);
    events.push(...options.initial.events);
    alerts.push(...options.initial.notifications);
    auditLogs.push(...options.initial.auditLogs);
  } else {
    const seededLost: LostReport[] = [];
    const seededFound: FoundReport[] = [];
    for (const seed of seedReports(now(), demoActor)) {
      const seeded = coordinateIntake(seed, seededLost, seededFound);
      if (seed.kind === 'lost') seededLost.push(seed);
      else seededFound.push(seed);
      const summary = summarize(seed, 'complete');
      records.set(seed.id, seed);
      summaries.set(seed.id, summary);
      matches.push(...seeded.matches);
      events.push(...seeded.events);
      alerts.push(...seeded.notifications);
      trackWrite(store.saveReport(seed, summary));
      seeded.matches.forEach((m) => trackWrite(store.saveMatch(m)));
      seeded.events.forEach((e) => trackWrite(store.saveEvent(e)));
      seeded.notifications.forEach((n) => trackWrite(store.saveNotification(n)));
    }
  }

  const recover = createRecoveryWorkflow(
    { records, cases: summaries, matches, events, notifications: alerts, auditLogs, attempts, approvals },
    (foundId) => claimEvidence.get(foundId),
    { now, clueReader: vault.forInterrogator, gemini, persist: store },
  );

  function submit(viewer: string, body: unknown): CaseSummary {
    const parsed = submissionSchema.safeParse(stripClientIdentity(body));
    if (!parsed.success) throw new ReportSubmissionError('Check the report fields and photo format.');
    if (queued >= QUEUE_LIMIT) throw new ReportSubmissionError('The intake queue is busy. Please try again shortly.');
    if (records.size >= REPORT_LIMIT) throw new ReportSubmissionError('This precinct has reached its report limit.');
    const draft = parsed.data;
    const places = [draft.input.location, ...(draft.kind === 'lost' ? draft.input.route : [])];
    if (!places.every(isOnCampus)) throw new ReportSubmissionError('Choose a location inside the campus area.');
    const filedAt = now();
    const observedAt = draft.kind === 'lost' ? draft.input.lossWindow.end : draft.input.foundAt;
    if (observedAt > filedAt) throw new ReportSubmissionError('Choose a date and time that has already passed.');
    const evidence = draft.photo ? decodeEvidence(draft.photo) : undefined;
    const envelope = {
      ...draft.input, id: crypto.randomUUID(), kind: draft.kind, createdAt: filedAt,
      reporterId: viewer, caseNumber, attributes: localIntake(draft.input),
    };
    const report = draft.kind === 'lost' ? lostReportSchema.parse(envelope) : foundReportSchema.parse(envelope);
    const summary = summarize(report, 'processing');
    caseNumber += 1;
    records.set(report.id, report);
    summaries.set(report.id, summary);
    queued += 1;
    queue = queue.then(async () => {
      try {
        if (evidence && report.kind === 'found') {
          await imageStorage.saveOriginal(report.id, Buffer.from(evidence.image.data, 'base64'));
        }
        const opposite = [...records.values()].filter((record) => record.kind !== report.kind
          && summaries.get(record.id)?.phase === 'complete' && !summaries.get(record.id)?.recovered);
        const result = gemini
          ? await coordinate({ gemini, report, opposite, photo: evidence, now, emit: (event) => {
            events.push(event);
            void store.saveEvent(event);
          } })
          : useLocalAgents(report, opposite, evidence, events, store);
        const completed = summarize(result.report, 'complete', Boolean(result.redacted));
        const ranked = result.matches.filter(({ lostId, foundId }) =>
          !summaries.get(lostId)?.recovered && !summaries.get(foundId)?.recovered)
          .map((entry) => matchSchema.parse(entry));
        const validPairs = new Set(ranked.map(({ lostId, foundId }) => `${lostId}:${foundId}`));
        const notifications = result.notifications.filter(({ matchId }) => validPairs.has(matchId))
          .map((entry) => notificationSchema.parse(entry));
        const notificationEvents = (gemini ? notifications : []).filter(({ caseId }) => caseId !== report.id).map(({ id, caseId, createdAt }) =>
          caseEventSchema.parse({
            id: `${id}:notifier`, caseId, at: createdAt, agent: 'notifier',
            type: 'notification_created', message: 'A possible match alert was added to this case.',
          }),
        );
        if (result.redacted) {
          vault.store(report.id, result.clues);
          await Promise.all([
            store.saveClues(report.id, result.clues),
            imageStorage.saveRedacted(report.id, result.redacted),
          ]);
        }
        if (draft.kind === 'found' && draft.privateEvidence) {
          claimEvidence.set(report.id, draft.privateEvidence);
          await store.savePrivateEvidence(report.id, draft.privateEvidence);
        }
        records.set(report.id, result.report);
        summaries.set(report.id, completed);
        matches.push(...ranked);
        alerts.push(...notifications);
        events.push(...notificationEvents);
        await Promise.all([
          store.saveReport(result.report, completed),
          ...ranked.map((m) => store.saveMatch(m)),
          ...notifications.map((n) => store.saveNotification(n)),
          ...notificationEvents.map((e) => store.saveEvent(e)),
        ]);
      } catch {
        const failed = summarize(report, 'failed');
        summaries.set(report.id, failed);
        const failEvent: CaseEvent = {
          id: crypto.randomUUID(), caseId: report.id, at: now(), agent: 'coordinator', type: 'step_failed',
          message: 'Investigation paused. You can file the report again to retry.',
        };
        events.push(failEvent);
        await Promise.all([store.saveReport(report, failed), store.saveEvent(failEvent)]);
      } finally {
        queued -= 1;
      }
    });
    return { ...summary };
  }

  return {
    snapshot: (viewer) => projectSnapshot(viewer, records, summaries, matches, events, alerts),
    publicEvidence: async (id) => {
      if (summaries.get(id)?.phase !== 'complete') return {};
      const signedUrl = await imageStorage.getSignedRedactedUrl(id);
      if (signedUrl) return { signedUrl };
      return { bytes: await imageStorage.getRedactedBytes(id) };
    },
    submit,
    recover,
    precinct: async () => {
      const result = await buildPrecinctData({ records, summaries, auditLogs, now: now(), gemini, cachedInsight: insightCache });
      insightCache = result.insightCache;
      return result.data;
    },
    markDonated: (id: string) => {
      const report = records.get(id);
      const summary = summaries.get(id);
      if (!report || report.kind !== 'found' || !summary || summary.recovered) return false;
      if (now() - report.createdAt < 30 * 24 * 60 * 60 * 1000) return false;
      const next = { ...summary, recovered: true };
      summaries.set(id, next);
      void store.saveSummary(next);
      return true;
    },
    idle: () => queue,
  };
}

function useLocalAgents(report: Report, opposite: readonly Report[], photo: ReturnType<typeof decodeEvidence> | undefined,
  events: CaseEvent[], store: CaseStore,
): CompletedInvestigation {
  const analyzed = { ...report, attributes: localIntake({ ...report, imageDescriptor: photo?.histogram }) };
  const result = coordinateIntake(analyzed, opposite.filter((item): item is LostReport => item.kind === 'lost'),
    opposite.filter((item): item is FoundReport => item.kind === 'found'));
  events.push(...result.events);
  result.events.forEach((e) => void store.saveEvent(e));
  return { report: analyzed, matches: result.matches, notifications: result.notifications, clues: [] };
}
