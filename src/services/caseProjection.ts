import type { CaseEvent, CaseSummary, Match, Notification, Report } from '../domain/types';
import { caseMatch } from './repository';
import type { CaseMatch, RepositorySnapshot } from './repository';

/** Projects cases for a viewer, keeping alerts, notebook activity, and route reasons participant-only. */
export function projectSnapshot(
  viewer: string,
  records: ReadonlyMap<string, Report>,
  cases: ReadonlyMap<string, CaseSummary>,
  matches: readonly Match[],
  events: readonly CaseEvent[],
  notifications: readonly Notification[],
): RepositorySnapshot {
  const visibleMatches: Record<string, CaseMatch[]> = Object.create(null) as Record<string, CaseMatch[]>;
  for (const match of matches) {
    const lost = cases.get(match.lostId);
    const found = cases.get(match.foundId);
    if (records.get(match.lostId)?.reporterId === viewer && found) {
      (visibleMatches[match.lostId] ??= []).push(caseMatch(match, found));
    }
    if (records.get(match.foundId)?.reporterId === viewer && lost) {
      (visibleMatches[match.foundId] ??= []).push(caseMatch({
        ...match, reasons: ['The reports align across available item and campus evidence.'],
      }, lost, false));
    }
  }
  for (const entries of Object.values(visibleMatches)) entries.sort((a, b) => b.score - a.score);
  const notices = notifications.filter((notice) => notice.recipientId === viewer);
  return {
    cases: [...cases.values()].filter((item) => item.phase === undefined || item.phase === 'complete'
      || records.get(item.id)?.reporterId === viewer).reverse(),
    matches: visibleMatches,
    events: events.filter((event) => records.get(event.caseId)?.reporterId === viewer).reverse(),
    alerts: notices.map(({ id, caseId, type, message, createdAt }) => ({ id, caseId, type, message, createdAt })).reverse(),
    matchCount: new Set(notices.map((notice) => notice.matchId)).size,
  };
}
