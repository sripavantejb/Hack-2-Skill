import { generateChallenge, gradeAnswers } from '../agents/interrogatorAgent';
import type { ClaimChallenge, ClaimClueReader } from '../agents/interrogatorAgent';
import { notifyRecoveryMilestone } from '../agents/notifierAgent';
import { nearestSafeSpot } from '../domain/campus';
import { CLAIM_POLICY, canAttemptClaim, isSuspiciousClaimant, recordFailedAttempt } from '../domain/claimPolicy';
import type { AttemptState } from '../domain/claimPolicy';
import { createHandoverCode, createHandoverToken, redeemHandoverToken } from '../domain/handoverToken';
import { claimQuestions, recoveryAction } from '../domain/recovery';
import type { PrivateEvidence, RecoveryView } from '../domain/recovery';
import { auditEntrySchema } from '../domain/schemas';
import type { AuditEntry, CaseEvent, CaseSummary, Match, Notification, Report } from '../domain/types';
import type { CaseStore, StoredApproval } from '../server/caseStore';
import type { Gemini } from './gemini';
import { ReportSubmissionError } from './reportSubmissionError';

type Store = {
  records: ReadonlyMap<string, Report>;
  cases: Map<string, CaseSummary>;
  matches: readonly Match[];
  events: CaseEvent[];
  notifications?: Notification[];
  auditLogs?: AuditEntry[];
  attempts?: Map<string, AttemptState>;
  approvals?: Map<string, StoredApproval>;
};
type EvidenceLookup = (foundId: string) => PrivateEvidence | undefined;
type RecoveryOptions = {
  now?: () => number;
  demo?: (lostId: string, foundId: string) => boolean;
  clueReader?: ClaimClueReader;
  gemini?: Gemini;
  persist?: CaseStore;
};

async function digest(code: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code)));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function manualChallenge(evidence: PrivateEvidence): ClaimChallenge {
  return {
    questions: [...claimQuestions],
    slots: [
      { kind: 'clue', clueId: 'manual-mark', answer: evidence.mark },
      { kind: 'clue', clueId: 'manual-detail', answer: evidence.detail },
      { kind: 'decoy', clueId: 'decoy', answer: 'none' },
    ],
  };
}

/** Verifies hidden clues or manual evidence, logs audits, notifies users, and closes handovers. */
export function createRecoveryWorkflow(
  store: Store, lookupEvidence: EvidenceLookup, options: RecoveryOptions = {},
): (viewer: string, payload: unknown) => Promise<RecoveryView> {
  const now = options.now ?? Date.now;
  const attempts = store.attempts ?? new Map<string, AttemptState>();
  const approvals = store.approvals ?? new Map<string, StoredApproval>();
  const invalidCodes = new Map<string, AttemptState>();
  const challenges = new Map<string, ClaimChallenge>();
  const auditLogs = store.auditLogs ?? [];

  async function log(caseId: string, agent: 'interrogator' | 'handover', message: string): Promise<void> {
    const event: CaseEvent = {
      id: crypto.randomUUID(), caseId, at: now(), agent,
      type: agent === 'interrogator' ? 'claim_reviewed' : 'handover_updated', message,
    };
    store.events.push(event);
    await options.persist?.saveEvent(event);
  }

  async function emitNotices(lost: Report, found: Report, type: 'claim_verified' | 'handover_ready'): Promise<void> {
    const created = notifyRecoveryMilestone({ lost, found, type, now: now() });
    if (store.notifications) store.notifications.push(...created);
    await Promise.all(created.map((item) => options.persist?.saveNotification(item)));
  }

  async function recordAudit(
    actorId: string, lostId: string, foundId: string,
    action: AuditEntry['action'], outcome: AuditEntry['outcome'], at: number,
  ): Promise<boolean> {
    const recent = auditLogs.filter((entry) =>
      entry.actorId === actorId && at - entry.at <= CLAIM_POLICY.suspiciousWindowMs).map((entry) => entry.foundId);
    const suspicious = isSuspiciousClaimant(recent, foundId);
    const entry = auditEntrySchema.parse({
      id: crypto.randomUUID(), actorId, lostId, foundId, action, outcome, suspicious, at,
    });
    auditLogs.push(entry);
    await options.persist?.saveAudit(entry);
    return suspicious;
  }

  async function resolveChallenge(claimKey: string, foundId: string): Promise<ClaimChallenge | null> {
    const cached = challenges.get(claimKey);
    if (cached) return cached;
    const redactorChallenge = options.clueReader
      ? await generateChallenge(options.gemini, options.clueReader, foundId) : null;
    if (redactorChallenge) {
      challenges.set(claimKey, redactorChallenge);
      return redactorChallenge;
    }
    const evidence = lookupEvidence(foundId);
    if (!evidence) return null;
    const fallback = manualChallenge(evidence);
    challenges.set(claimKey, fallback);
    return fallback;
  }

  return async (viewer, payload) => {
    const request = recoveryAction.safeParse(payload);
    if (!request.success) throw new ReportSubmissionError('Check the recovery request.');
    const { lostId, foundId, action } = request.data;
    const lost = store.records.get(lostId);
    const found = store.records.get(foundId);
    const demo = options.demo?.(lostId, foundId) === true && lost?.reporterId === viewer;
    const claimant = lost?.reporterId === viewer && found?.reporterId !== viewer;
    const finder = found?.reporterId === viewer && lost?.reporterId !== viewer;
    if (!lost || !found || (!demo && !claimant && !finder)
      || !store.matches.some((match) => match.lostId === lostId && match.foundId === foundId)) {
      throw new ReportSubmissionError('This recovery is unavailable to your session.');
    }
    const role = demo ? 'demo' : claimant ? 'claimant' : 'finder';
    const claimKey = `${viewer}:${foundId}`;
    const meeting = nearestSafeSpot(found.location);
    const unmatched: RecoveryView = { role, status: 'unavailable' };
    const approval = approvals.get(foundId);
    if (approval && approval.lostId !== lostId) return unmatched;
    if (approval?.complete) return { role, status: 'complete', meeting: approval.meeting, ...(role !== 'claimant' ? { badge: 'Good Samaritan' as const } : {}) };
    const isOwner = approval?.owner === viewer;

    if (action === 'issue') {
      if (!approval || !isOwner || role === 'finder') return unmatched;
      const code = createHandoverCode(crypto.getRandomValues(new Uint8Array(32)));
      const hashed = await digest(code);
      if (approval.complete) return { role, status: 'complete', meeting: approval.meeting };
      approval.token = createHandoverToken(hashed, now());
      await options.persist?.saveApproval(approval);
      await recordAudit(viewer, lostId, foundId, 'issue', 'passed', now());
      await log(lostId, 'handover', 'An owner-only pickup code was issued.');
      await emitNotices(lost, found, 'handover_ready');
      return { role, status: 'verified', meeting: approval.meeting, code, expiresAt: approval.token.expiresAt };
    }

    if (action === 'confirm') {
      if (!approval || !approval.token || (!demo && !finder)) return unmatched;
      const hashed = await digest(request.data.code);
      if (approval.complete) return { role, status: 'complete', meeting: approval.meeting, badge: 'Good Samaritan' };
      const recent = invalidCodes.get(claimKey) ?? { failedAttempts: 0 };
      if (!canAttemptClaim(recent, now())) throw new ReportSubmissionError('Pickup confirmation is temporarily locked.');
      const consumed = redeemHandoverToken(approval.token, hashed, now());
      if (!consumed) {
        invalidCodes.set(claimKey, recordFailedAttempt(recent, now()));
        await recordAudit(viewer, lostId, foundId, 'confirm', 'failed', now());
        throw new ReportSubmissionError('The pickup code is invalid or expired. Ask the owner to issue a fresh code.');
      }
      approval.token = consumed;
      approval.complete = true;
      await options.persist?.saveApproval(approval);
      await recordAudit(viewer, lostId, foundId, 'confirm', 'passed', now());
      for (const id of [lostId, foundId]) {
        const item = store.cases.get(id);
        if (item) {
          const next = { ...item, recovered: true };
          store.cases.set(id, next);
          await options.persist?.saveSummary(next);
        }
        await log(id, 'handover', 'Pickup confirmed. The item was returned.');
      }
      return { role, status: 'complete', meeting: approval.meeting, badge: 'Good Samaritan' };
    }

    if (approval) return { role, status: 'verified', meeting: approval.meeting };
    if (role === 'finder') return { role, status: 'waiting' };
    const challenge = await resolveChallenge(claimKey, foundId);
    if (!challenge) return unmatched;

    let attempt = attempts.get(claimKey) ?? { failedAttempts: 0 };
    const at = now();
    if (!canAttemptClaim(attempt, at)) {
      return { role, status: 'locked', attemptsRemaining: 0, retryAt: attempt.lockedUntil };
    }
    if (attempt.lockedUntil !== undefined) attempt = { failedAttempts: 0 };
    if (action === 'verify') {
      const passed = await gradeAnswers(options.gemini, challenge, request.data.answers);
      if (passed) {
        const createdApproval: StoredApproval = { foundId, owner: viewer, lostId, complete: false, meeting };
        approvals.set(foundId, createdApproval);
        await options.persist?.saveApproval(createdApproval);
        await recordAudit(viewer, lostId, foundId, 'verify', 'passed', at);
        await log(lostId, 'interrogator', 'Ownership verified. Pickup is ready to arrange.');
        await log(foundId, 'handover', 'The owner was verified and can now arrange pickup.');
        await emitNotices(lost, found, 'claim_verified');
        return { role, status: 'verified', meeting };
      }
      attempt = recordFailedAttempt(attempt, at);
      attempts.set(claimKey, attempt);
      await options.persist?.saveAttempt(claimKey, attempt);
      await recordAudit(viewer, lostId, foundId, 'verify', attempt.lockedUntil ? 'locked' : 'failed', at);
      await log(lostId, 'interrogator', 'Ownership could not be verified on this attempt.');
      if (attempt.lockedUntil) return { role, status: 'locked', attemptsRemaining: 0, retryAt: attempt.lockedUntil };
    }
    return {
      role, status: 'questions', questions: challenge.questions,
      attemptsRemaining: CLAIM_POLICY.maxAttempts - attempt.failedAttempts,
    };
  };
}
