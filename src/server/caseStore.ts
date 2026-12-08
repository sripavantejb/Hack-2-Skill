import type { AttemptState } from '../domain/claimPolicy';
import type { PrivateEvidence } from '../domain/recovery';
import type {
  AuditEntry, CampusLocation, CaseEvent, CaseSummary, HandoverToken, Match, Notification, Report, SecretClue,
} from '../domain/types';

export interface StoredApproval {
  readonly foundId: string;
  readonly owner: string;
  readonly lostId: string;
  token?: HandoverToken;
  complete: boolean;
  readonly meeting: CampusLocation;
}

export interface StoredAttempt {
  readonly key: string;
  readonly state: AttemptState;
}

export interface PersistedState {
  readonly reports: Report[];
  readonly summaries: CaseSummary[];
  readonly matches: Match[];
  readonly events: CaseEvent[];
  readonly notifications: Notification[];
  readonly clues: { foundId: string; items: SecretClue[] }[];
  readonly privateEvidence: { foundId: string; evidence: PrivateEvidence }[];
  readonly attempts: StoredAttempt[];
  readonly approvals: StoredApproval[];
  readonly auditLogs: AuditEntry[];
  readonly images: { foundId: string; png: Buffer }[];
}

export interface CaseStore {
  readonly kind: 'memory' | 'firestore';
  load(): Promise<PersistedState>;
  saveReport(report: Report, summary: CaseSummary): Promise<void>;
  saveSummary(summary: CaseSummary): Promise<void>;
  saveClues(foundId: string, clues: readonly SecretClue[]): Promise<void>;
  savePrivateEvidence(foundId: string, evidence: PrivateEvidence): Promise<void>;
  saveMatch(match: Match): Promise<void>;
  saveEvent(event: CaseEvent): Promise<void>;
  saveNotification(notification: Notification): Promise<void>;
  saveAttempt(key: string, state: AttemptState): Promise<void>;
  saveApproval(approval: StoredApproval): Promise<void>;
  saveAudit(entry: AuditEntry): Promise<void>;
  close(): Promise<void>;
}

const emptyState = (): PersistedState => ({
  reports: [], summaries: [], matches: [], events: [], notifications: [],
  clues: [], privateEvidence: [], attempts: [], approvals: [], auditLogs: [], images: [],
});

/** Creates an in-memory store with no external I/O for tests and TEST_MODE runs. */
export function createMemoryStore(): CaseStore {
  const noop = async (): Promise<void> => undefined;
  return {
    kind: 'memory',
    load: async () => emptyState(),
    saveReport: noop,
    saveSummary: noop,
    saveClues: noop,
    savePrivateEvidence: noop,
    saveMatch: noop,
    saveEvent: noop,
    saveNotification: noop,
    saveAttempt: noop,
    saveApproval: noop,
    saveAudit: noop,
    close: noop,
  };
}
