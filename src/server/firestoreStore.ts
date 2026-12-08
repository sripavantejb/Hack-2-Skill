import type { Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { privateEvidenceSchema } from '../domain/recovery';
import {
  auditEntrySchema, campusLocationSchema, caseEventSchema, caseSummarySchema, foundReportSchema,
  handoverTokenSchema, lostReportSchema, matchSchema, notificationSchema, secretClueSchema,
} from '../domain/schemas';
import type {
  AuditEntry, CaseEvent, CaseSummary, Match, Notification, Report, SecretClue,
} from '../domain/types';
import type { CaseStore, PersistedState, StoredApproval, StoredAttempt } from './caseStore';

const reportSchema = z.discriminatedUnion('kind', [lostReportSchema, foundReportSchema]);
const clueDocSchema = z.object({ foundId: z.string(), items: z.array(secretClueSchema) }).strict();
const privateDocSchema = z.object({ foundId: z.string(), evidence: privateEvidenceSchema }).strict();
const attemptDocSchema = z.object({
  key: z.string(),
  state: z.object({ failedAttempts: z.number().int().nonnegative(), lockedUntil: z.number().int().optional() }).strict(),
}).strict();
const approvalDocSchema = z.object({
  foundId: z.string(), owner: z.string(), lostId: z.string(),
  token: handoverTokenSchema.optional(), complete: z.boolean(), meeting: campusLocationSchema,
}).strict();

const COLLECTIONS = {
  reports: 'reports',
  summaries: 'summaries',
  clues: 'secret_clues',
  privateEvidence: 'private_evidence',
  matches: 'matches',
  events: 'case_events',
  notifications: 'notifications',
  attempts: 'recovery_attempts',
  approvals: 'recovery_approvals',
  auditLogs: 'audit_logs',
} as const;

const READ_LIMIT = 500;

function parseDocs<T>(docs: readonly Record<string, unknown>[], schema: z.ZodType<T, z.ZodTypeDef, unknown>): T[] {
  return docs.flatMap((doc) => {
    const parsed = schema.safeParse(doc);
    return parsed.success ? [parsed.data] : [];
  });
}

function stripUndefined(value: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (v !== undefined) clean[k] = v;
  }
  return clean;
}

/** Implements `CaseStore` over Cloud Firestore with schema-validated reads and bounded queries. */
export function createFirestoreStore(db: Firestore): CaseStore {
  async function readCollection(name: string, orderField?: string): Promise<Record<string, unknown>[]> {
    const ref = db.collection(name);
    const snap = await (orderField ? ref.orderBy(orderField, 'desc') : ref).limit(READ_LIMIT).get();
    return snap.docs.map((doc) => doc.data() as Record<string, unknown>);
  }

  return {
    kind: 'firestore',
    async load(): Promise<PersistedState> {
      const [reports, summaries, matches, events, notifications, clues, privateDocs, attempts, approvals, auditLogs] =
        await Promise.all([
          readCollection(COLLECTIONS.reports, 'createdAt'),
          readCollection(COLLECTIONS.summaries, 'createdAt'),
          readCollection(COLLECTIONS.matches),
          readCollection(COLLECTIONS.events, 'at'),
          readCollection(COLLECTIONS.notifications, 'createdAt'),
          readCollection(COLLECTIONS.clues),
          readCollection(COLLECTIONS.privateEvidence),
          readCollection(COLLECTIONS.attempts),
          readCollection(COLLECTIONS.approvals),
          readCollection(COLLECTIONS.auditLogs, 'at'),
        ]);
      return {
        reports: parseDocs<Report>(reports, reportSchema),
        summaries: parseDocs<CaseSummary>(summaries, caseSummarySchema),
        matches: parseDocs<Match>(matches, matchSchema),
        events: parseDocs<CaseEvent>(events, caseEventSchema),
        notifications: parseDocs<Notification>(notifications, notificationSchema),
        clues: parseDocs(clues, clueDocSchema),
        privateEvidence: parseDocs(privateDocs, privateDocSchema),
        attempts: parseDocs<StoredAttempt>(attempts, attemptDocSchema),
        approvals: parseDocs<StoredApproval>(approvals, approvalDocSchema),
        auditLogs: parseDocs<AuditEntry>(auditLogs, auditEntrySchema),
        images: [],
      };
    },
    saveReport: async (report, summary) => {
      await Promise.all([
        db.collection(COLLECTIONS.reports).doc(report.id).set(stripUndefined(report as unknown as Record<string, unknown>)),
        db.collection(COLLECTIONS.summaries).doc(summary.id).set(stripUndefined(summary as unknown as Record<string, unknown>)),
      ]);
    },
    saveSummary: async (summary) => {
      await db.collection(COLLECTIONS.summaries).doc(summary.id).set(stripUndefined(summary as unknown as Record<string, unknown>));
    },
    saveClues: async (foundId, items: readonly SecretClue[]) => {
      await db.collection(COLLECTIONS.clues).doc(foundId).set({ foundId, items: [...items] });
    },
    savePrivateEvidence: async (foundId, evidence) => {
      await db.collection(COLLECTIONS.privateEvidence).doc(foundId).set({ foundId, evidence });
    },
    saveMatch: async (match) => {
      await db.collection(COLLECTIONS.matches).doc(`${match.lostId}_${match.foundId}`).set(match);
    },
    saveEvent: async (event) => {
      await db.collection(COLLECTIONS.events).doc(event.id).set(event);
    },
    saveNotification: async (notice) => {
      await db.collection(COLLECTIONS.notifications).doc(notice.id).set(stripUndefined(notice as unknown as Record<string, unknown>));
    },
    saveAttempt: async (key, state) => {
      await db.collection(COLLECTIONS.attempts).doc(encodeURIComponent(key)).set({ key, state: stripUndefined(state) });
    },
    saveApproval: async (approval) => {
      await db.collection(COLLECTIONS.approvals).doc(approval.foundId).set(stripUndefined(approval as unknown as Record<string, unknown>));
    },
    saveAudit: async (entry) => {
      await db.collection(COLLECTIONS.auditLogs).doc(entry.id).set(entry);
    },
    close: async () => undefined,
  };
}
