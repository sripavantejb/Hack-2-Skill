import { privateEvidenceSchema } from '../domain/recovery';
import type { PrivateEvidence } from '../domain/recovery';
import { createRecoveryWorkflow } from './recoveryWorkflow';
import { parseItinerary } from '../agents/itineraryAgent';
import { coordinateIntake } from '../agents/localCoordinator';
import { run as intake } from '../agents/localIntake';
import { generatePrecinctInsight } from '../agents/precinctAgent';
import { publicCampusZone } from '../domain/campus';
import { CAMPUS_LOCATIONS } from '../domain/campusData';
import { DAY_MS } from '../domain/time';
import {
  caseEventSchema, foundReportSchema, foundReportInputSchema, lostReportSchema,
  lostReportInputSchema, matchSchema, notificationSchema,
} from '../domain/schemas';
import type { AuditEntry, CaseEvent, CaseSummary, FoundReport, FoundReportInput, LostReport, LostReportInput,
  Match, Notification, Report,
} from '../domain/types';
import { describeImage } from './imageEvidence';
import { projectSnapshot } from './caseProjection';
import { summarize } from './caseSnapshot';
import type { Repository, RepositorySnapshot } from './repository';
import { demoActor, seedReports } from './seedReports';
import { ReportSubmissionError } from './reportSubmissionError';

type Options = {
  now?: () => number;
  id?: () => string;
  actorId?: string;
  seeded?: boolean;
  describePhoto?: (file: File) => Promise<number[]>;
};

const empty: RepositorySnapshot = { cases: [], matches: {}, events: [], alerts: [], matchCount: 0 };

/** Creates a session-local repository with schema-validated report intake and a public projection. */
export function createMemoryRepository(options: Options = {}): Repository {
  const now = options.now ?? Date.now;
  const nextId = options.id ?? (() => crypto.randomUUID());
  const actorId = options.actorId ?? demoActor;
  const describe = options.describePhoto ?? describeImage;
  const lost = new Map<string, LostReport>();
  const found = new Map<string, FoundReport>();
  const records = new Map<string, Report>();
  const cases = new Map<string, CaseSummary>();
  const matches: Match[] = [];
  const events: CaseEvent[] = [];
  const notifications: Notification[] = [];
  const auditLogs: AuditEntry[] = [];
  const listeners = new Set<() => void>();
  const privateClues = new Map<string, PrivateEvidence>();
  if (options.seeded !== false) privateClues.set('demo-37', {
    mark: 'Blue star sticker', detail: 'Small white scratch', noInventoryLabel: true,
  });
  const recover = createRecoveryWorkflow({ records, cases, matches, events, notifications, auditLogs }, (id) => privateClues.get(id),
    { now, demo: (lostId, foundId) => options.seeded !== false && lostId === 'demo-33' && foundId === 'demo-37' });
  let snapshot = empty;
  let caseNumber = 43;

  function publish(): void {
    snapshot = projectSnapshot(actorId, records, cases, matches, events, notifications);
  }

  function updated(): void {
    publish();
    for (const listener of listeners) listener();
  }

  function commit(report: Report): CaseSummary {
    if (cases.has(report.id)) throw new Error('This report already exists.');
    const open = (candidate: Report): boolean => !cases.get(candidate.id)?.recovered;
    const result = coordinateIntake(report, [...lost.values()].filter(open), [...found.values()].filter(open));
    const summary = summarize(report);
    const nextMatches = result.matches.map((match) => matchSchema.parse(match));
    const nextEvents = result.events.map((event) => caseEventSchema.parse(event));
    const nextAlerts = result.notifications.map((notification) => notificationSchema.parse(notification));
    if (report.kind === 'lost') lost.set(report.id, report);
    else found.set(report.id, report);
    records.set(report.id, report);
    cases.set(report.id, summary);
    matches.push(...nextMatches);
    events.push(...nextEvents);
    notifications.push(...nextAlerts);
    return { ...summary };
  }

  if (options.seeded !== false) {
    for (const report of seedReports(now(), actorId)) commit(report);
    publish();
  }

  async function submit(
    request: { kind: 'lost'; input: LostReportInput } | { kind: 'found'; input: FoundReportInput },
    photo?: File, privateEvidence?: PrivateEvidence,
  ): Promise<CaseSummary> {
    const draft = request.kind === 'lost'
      ? { kind: request.kind, input: lostReportInputSchema.parse(request.input) } as const
      : { kind: request.kind, input: foundReportInputSchema.parse(request.input) } as const;
    const observedAt = draft.kind === 'lost' ? draft.input.lossWindow.end : draft.input.foundAt;
    if (observedAt > now()) throw new ReportSubmissionError('Choose a date and time that has already passed.');
    const imageDescriptor = photo ? await describe(photo) : undefined;
    const record = {
      ...draft.input,
      id: nextId(), reporterId: actorId, kind: draft.kind, caseNumber, createdAt: now(),
      attributes: intake({ ...draft.input, imageDescriptor }),
    };
    const report = draft.kind === 'lost' ? lostReportSchema.parse(record) : foundReportSchema.parse(record);
    const validatedEvidence = privateEvidence === undefined ? undefined : privateEvidenceSchema.parse(privateEvidence);
    const summary = commit(report);
    if (validatedEvidence && report.kind === 'found') privateClues.set(report.id, validatedEvidence);
    caseNumber += 1;
    updated();
    return summary;
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    submitLost: (input, photo) => submit({ kind: 'lost', input }, photo),
    submitFound: (input, photo, evidence) => submit({ kind: 'found', input }, photo, evidence),
    recover: async (action) => {
      const outcome = await recover(actorId, action);
      if (action.action !== 'status') updated();
      return outcome;
    },
    parseItinerary: (notes) => parseItinerary(notes),
    fetchPrecinct: async (testAdmin = false) => {
      if (!testAdmin) throw new ReportSubmissionError('Admin privileges (`admin` custom claim) are required.');
      const at = now();
      const zoneCounts = new Map<string, number>();
      const donationQueue = [...records.values()]
        .filter((r) => r.kind === 'found' && !cases.get(r.id)?.recovered && at - r.createdAt >= 30 * DAY_MS)
        .map((r) => ({ id: r.id, caseNumber: r.caseNumber, title: r.title, category: r.category, location: publicCampusZone(r.location).name, ageDays: Math.floor((at - r.createdAt) / DAY_MS) }));
      for (const r of records.values()) {
        const zone = publicCampusZone(r.location).name;
        zoneCounts.set(zone, (zoneCounts.get(zone) ?? 0) + 1);
      }
      const hotspots = Object.values(CAMPUS_LOCATIONS).map((loc) => ({ name: loc.name, count: zoneCounts.get(loc.name) ?? 0, lat: loc.lat, lng: loc.lng }));
      const top = hotspots.reduce((a, b) => (b.count > a.count ? b : a), hotspots[0] ?? { name: 'Central Library', count: 0 });
      const suspiciousClaims = auditLogs.filter((entry) => entry.suspicious).map((entry) => ({
        id: entry.id, actorTag: `user-${entry.actorId.slice(0, 6)}`, lostId: entry.lostId, foundId: entry.foundId,
        action: entry.action, outcome: entry.outcome, at: entry.at,
      }));
      const insight = await generatePrecinctInsight({
        topZone: top.name, topZoneCount: top.count, topCategory: 'Electronics',
        unclaimedDonationCount: donationQueue.length, suspiciousCount: suspiciousClaims.length,
      });
      return { insight, hotspots, donationQueue, suspiciousClaims };
    },
  };
}
