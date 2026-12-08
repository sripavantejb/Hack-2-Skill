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
    cases: [...cases.values()].filter((item) => {
      const report = records.get(item.id);
      const owns = report?.reporterId === viewer;
      const matchedFinder = report?.kind === 'lost' && matches.some((match) =>
        match.lostId === item.id && records.get(match.foundId)?.reporterId === viewer);
      if (report?.kind === 'lost' && !owns && !matchedFinder) return false;
      return item.phase === undefined || item.phase === 'complete' || owns;
    }).reverse(),
    matches: visibleMatches,
    events: events.filter((event) => records.get(event.caseId)?.reporterId === viewer).reverse(),
    alerts: notices.map(({ id, caseId, type, message, createdAt }) => ({ id, caseId, type, message, createdAt })).reverse(),
    matchCount: new Set(notices.map((notice) => notice.matchId)).size,
  };
}
