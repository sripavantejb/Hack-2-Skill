import type { FoundReport, LostReport, Notification } from '../domain/types';

/** Creates one in-app notification per participant and candidate case. */
export function run(lost: LostReport, found: FoundReport, now: number): Notification[] {
  const matchId = `${lost.id}:${found.id}`;
  return [lost, found].map((report) => ({
    id: `${matchId}:${report.id}`,
    matchId,
    recipientId: report.reporterId,
    caseId: report.id,
    type: 'possible_match',
    createdAt: now,
  }));
}
