import { z } from 'zod';
import { privateEvidenceSchema } from '../domain/recovery';
import type { PrivateEvidence, RecoveryView } from '../domain/recovery';
import { createRecoveryWorkflow } from '../services/recoveryWorkflow';
import { isOnCampus } from '../domain/campus';
import type { CompletedInvestigation } from '../agents/coordinator';
import { coordinate } from '../agents/coordinator';
import { coordinateIntake } from '../agents/localCoordinator';
import { run as localIntake } from '../agents/localIntake';
import { caseEventSchema, foundReportInputSchema, foundReportSchema, lostReportInputSchema,
  lostReportSchema, matchSchema, notificationSchema,
} from '../domain/schemas';
import type { CaseEvent, CaseSummary, FoundReport, LostReport, Match, Notification, Report } from '../domain/types';
import { projectSnapshot } from '../services/caseProjection';
import { summarize } from '../services/caseSnapshot';
import type { Gemini } from '../services/gemini';
import { decodeEvidence, MAX_EVIDENCE_BYTES } from '../services/imageRedaction';
import type { RepositorySnapshot } from '../services/repository';
import { demoActor, seedReports } from '../services/seedReports';
import { ReportSubmissionError } from '../services/reportSubmissionError';
import { createClueVault } from './clueVault';

const photo = z.string().min(1).max(Math.ceil(MAX_EVIDENCE_BYTES / 3) * 4)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/).optional();
export const submissionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('lost'), input: lostReportInputSchema, photo }).strict(),
  z.object({ kind: z.literal('found'), input: foundReportInputSchema, photo, privateEvidence: privateEvidenceSchema.optional() }).strict(),
]);

const REPORT_LIMIT = 80;
const QUEUE_LIMIT = 4;

export interface CaseService {
  snapshot(viewer: string): RepositorySnapshot;
  submit(viewer: string, body: unknown): CaseSummary;
  publicEvidence(id: string): Buffer | undefined;
  idle(): Promise<void>;
  recover(viewer: string, action: unknown): Promise<RecoveryView>;
}

/** Holds a bounded multi-user pilot case store. Only sanitized projections leave this service. */
export function createCaseService(gemini: Gemini | undefined, now: () => number = Date.now): CaseService {
  const records = new Map<string, Report>();
  const summaries = new Map<string, CaseSummary>();
  const images = new Map<string, Buffer>();
  const matches: Match[] = [];
  const events: CaseEvent[] = [];
  const alerts: Notification[] = [];
  const vault = createClueVault();
  const claimEvidence = new Map<string, PrivateEvidence>();
  const recover = createRecoveryWorkflow({ records, cases: summaries, matches, events },
    (foundId) => claimEvidence.get(foundId), { now });
  let caseNumber = 43;
  let queued = 0;
  let queue = Promise.resolve();

  const seededLost: LostReport[] = [];
  const seededFound: FoundReport[] = [];
  for (const seed of seedReports(now(), demoActor)) {
    const seeded = coordinateIntake(seed, seededLost, seededFound);
    if (seed.kind === 'lost') seededLost.push(seed);
    else seededFound.push(seed);
    records.set(seed.id, seed);
    summaries.set(seed.id, summarize(seed, 'complete'));
    matches.push(...seeded.matches);
    events.push(...seeded.events);
    alerts.push(...seeded.notifications);
  }

  function submit(viewer: string, body: unknown): CaseSummary {
    const parsed = submissionSchema.safeParse(body);
    if (!parsed.success) throw new ReportSubmissionError('Check the report fields and photo format.');
    if (queued >= QUEUE_LIMIT) throw new ReportSubmissionError('The intake queue is busy. Please try again shortly.');
    if (records.size >= REPORT_LIMIT) throw new ReportSubmissionError('This precinct has reached its report limit.');
    const draft = parsed.data;
    const places = [draft.input.location, ...(draft.kind === 'lost' ? draft.input.route : [])];
    if (!places.every(isOnCampus)) {
      throw new ReportSubmissionError('Choose a location inside the campus area.');
    }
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
        const opposite = [...records.values()].filter((record) => record.kind !== report.kind
          && summaries.get(record.id)?.phase === 'complete' && !summaries.get(record.id)?.recovered);
        const result = gemini
          ? await coordinate({ gemini, report, opposite, photo: evidence, now, emit: (event) => events.push(event) })
          : useLocalAgents(report, opposite, evidence, events);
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
          images.set(report.id, result.redacted);
        }
        if (draft.kind === 'found' && draft.privateEvidence) claimEvidence.set(report.id, draft.privateEvidence);
        records.set(report.id, result.report);
        summaries.set(report.id, completed);
        matches.push(...ranked);
        alerts.push(...notifications);
        events.push(...notificationEvents);
      } catch {
        summaries.set(report.id, summarize(report, 'failed'));
        events.push({
          id: crypto.randomUUID(), caseId: report.id, at: now(), agent: 'coordinator', type: 'step_failed',
          message: 'Investigation paused. You can file the report again to retry.',
        });
      } finally {
        queued -= 1;
      }
    });
    return { ...summary };
  }

  return {
    snapshot: (viewer) => projectSnapshot(viewer, records, summaries, matches, events, alerts),
    publicEvidence: (id) => summaries.get(id)?.phase === 'complete' ? images.get(id) : undefined,
    submit, recover, idle: () => queue,
  };
}

function useLocalAgents(report: Report, opposite: readonly Report[], photo: ReturnType<typeof decodeEvidence> | undefined,
  events: CaseEvent[],
): CompletedInvestigation {
  const analyzed = { ...report, attributes: localIntake({ ...report, imageDescriptor: photo?.histogram }) };
  const result = coordinateIntake(analyzed, opposite.filter((item): item is LostReport => item.kind === 'lost'),
    opposite.filter((item): item is FoundReport => item.kind === 'found'));
  events.push(...result.events);
  return { report: analyzed, matches: result.matches, notifications: result.notifications, clues: [] };
}
