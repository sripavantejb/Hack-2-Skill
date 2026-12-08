import type { CaseEvent, FoundReport, LostReport, Match, Notification, Report } from '../domain/types';
import { run as matchReport } from './localMatcher';
import { run as notifyParticipants } from './notifierAgent';

interface PipelineResult {
  matches: Match[];
  events: CaseEvent[];
  notifications: Notification[];
}

/** Plans the local report workflow before the repository commits any state. */
export function coordinateIntake(
  report: Report,
  lost: readonly LostReport[],
  found: readonly FoundReport[],
): PipelineResult {
  const { id, createdAt } = report;
  const matches = matchReport(report, { lost, found });
  const candidateLookup = new Map((report.kind === 'lost' ? found : lost).map((candidate) => [candidate.id, candidate]));
  const notifications = matches.flatMap((match) => {
    const candidate = candidateLookup.get(report.kind === 'lost' ? match.foundId : match.lostId);
    if (report.kind === 'lost' && candidate?.kind === 'found') return notifyParticipants(report, candidate, createdAt);
    if (report.kind === 'found' && candidate?.kind === 'lost') return notifyParticipants(candidate, report, createdAt);
    throw new Error('A matched report is missing from the candidate set.');
  });
  const events: CaseEvent[] = [
    {
      id: `${id}:intake`, caseId: id, at: createdAt, agent: 'intake', type: 'report_received',
      message: 'Report filed and item attributes recorded.',
    },
    {
      id: `${id}:matcher`, caseId: id, at: createdAt, agent: 'matcher', type: 'match_scan',
      message: matches.length === 1 ? 'Scan found one possible match.' : `Scan found ${matches.length} possible matches.`,
    },
  ];
  if (report.kind === 'found') events.splice(1, 0, {
    id: `${id}:redactor`, caseId: id, at: createdAt, agent: 'redactor', type: 'step_completed',
    message: 'Demo evidence policy applied. Original photos stay off case listings.',
  });
  if (notifications.length === 0) events.push({
    id: `${id}:notifier`, caseId: id, at: createdAt, agent: 'notifier', type: 'step_completed',
    message: 'No possible match alerts were needed.',
  });
  for (const notification of notifications) {
    events.push({
      id: `${notification.id}:notifier`, caseId: notification.caseId, at: createdAt,
      agent: 'notifier', type: 'notification_created', message: 'A possible match alert was added to this case.',
    });
  }
  return { matches, events, notifications };
}
