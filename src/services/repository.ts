import type { PrivateEvidence, RecoveryAction, RecoveryView } from '../domain/recovery';
import type {
  CaseEvent, CaseSummary, FoundReportInput, ItineraryStop, LostReportInput, Match, Notification,
} from '../domain/types';

export type CaseMatch = { relatedCase: CaseSummary; score: number; reasons: readonly string[]; factors?: Match['components'] };
export type CaseAlert = {
  id: string; caseId: string; type?: Notification['type']; message?: string; createdAt: number;
};

export interface PrecinctDonationItem {
  readonly id: string;
  readonly caseNumber: number;
  readonly title: string;
  readonly category: string;
  readonly location: string;
  readonly ageDays: number;
}

export interface PrecinctAuditItem {
  readonly id: string;
  readonly actorTag: string;
  readonly lostId: string;
  readonly foundId: string;
  readonly action: 'verify' | 'issue' | 'confirm';
  readonly outcome: 'passed' | 'failed' | 'locked';
  readonly at: number;
}

export interface PrecinctData {
  readonly insight: string;
  readonly hotspots: readonly { name: string; count: number; lat: number; lng: number }[];
  readonly donationQueue: readonly PrecinctDonationItem[];
  readonly suspiciousClaims: readonly PrecinctAuditItem[];
}

export interface RepositorySnapshot {
  readonly cases: readonly CaseSummary[];
  readonly matches: Readonly<Record<string, readonly CaseMatch[]>>;
  readonly events: readonly CaseEvent[];
  readonly alerts: readonly CaseAlert[];
  readonly matchCount: number;
  readonly syncError?: string;
}

/** Supplies browser-safe report views and accepts submissions through one local or remote adapter. */
export interface Repository {
  readonly mode?: 'server';
  readonly webSearchEnabled?: boolean;
  readonly getSnapshot: () => RepositorySnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  readonly submitLost: (input: LostReportInput, photo?: File) => Promise<CaseSummary>;
  readonly recover?: (action: RecoveryAction) => Promise<RecoveryView>;
  readonly submitFound: (input: FoundReportInput, photo?: File, evidence?: PrivateEvidence) => Promise<CaseSummary>;
  readonly parseItinerary?: (notes: string) => Promise<ItineraryStop[]>;
  readonly fetchPrecinct?: (testAdmin?: boolean) => Promise<PrecinctData>;
}

/** Filters a raw match to the fields displayed in an authorized case view. */
export function caseMatch(match: Match, relatedCase: CaseSummary, showFactors = true): CaseMatch {
  return { relatedCase, score: match.score, reasons: [...match.reasons],
    ...(showFactors ? { factors: { ...match.components } } : {}) };
}
