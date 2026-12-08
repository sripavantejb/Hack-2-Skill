import { notificationSchema } from '../domain/schemas';
import type { Notification, Report } from '../domain/types';

/** Creates participant-scoped notifications when a match qualifies. */
export function run(lost: Report, found: Report, now: number): Notification[] {
  const matchId = `${lost.id}:${found.id}`;
  return [
    notificationSchema.parse({
      id: `${matchId}:${lost.id}`, recipientId: lost.reporterId, caseId: lost.id,
      matchId, type: 'possible_match', message: 'Possible match found for your lost report.', createdAt: now,
    }),
    notificationSchema.parse({
      id: `${matchId}:${found.id}`, recipientId: found.reporterId, caseId: found.id,
      matchId, type: 'possible_match', message: 'Possible owner match found for the item you logged.', createdAt: now,
    }),
  ];
}

/** Emits recovery milestone notifications when ownership is verified or pickup is ready. */
export function notifyRecoveryMilestone(input: {
  lost: Report; found: Report; type: 'claim_verified' | 'handover_ready'; now: number;
}): Notification[] {
  const matchId = `${input.lost.id}:${input.found.id}`;
  const label = input.type === 'claim_verified'
    ? 'Ownership verified. Ready to arrange pickup.'
    : 'Handover code issued and pickup spot confirmed.';
  return [
    notificationSchema.parse({
      id: crypto.randomUUID(), recipientId: input.lost.reporterId,
      caseId: input.lost.id, matchId, type: input.type, message: label, createdAt: input.now,
    }),
    notificationSchema.parse({
      id: crypto.randomUUID(), recipientId: input.found.reporterId,
      caseId: input.found.id, matchId, type: input.type, message: label, createdAt: input.now,
    }),
  ];
}
