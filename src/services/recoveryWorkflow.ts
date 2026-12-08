import { campusLocations } from '../config';
import { CLAIM_POLICY, canAttemptClaim, recordFailedAttempt } from '../domain/claimPolicy';
import type { AttemptState } from '../domain/claimPolicy';
import { createHandoverCode, createHandoverToken, redeemHandoverToken } from '../domain/handoverToken';
import { claimQuestions, recoveryAction } from '../domain/recovery';
import type { PrivateEvidence, RecoveryView } from '../domain/recovery';
import type { CaseEvent, CaseSummary, HandoverToken, Match, Report } from '../domain/types';
import { ReportSubmissionError } from './reportSubmissionError';

type Approval = { owner: string; lostId: string; token?: HandoverToken; complete: boolean };
type Store = {
  records: ReadonlyMap<string, Report>;
  cases: Map<string, CaseSummary>;
  matches: readonly Match[];
  events: CaseEvent[];
};
type EvidenceLookup = (foundId: string) => PrivateEvidence | undefined;

const normalize = (value: string): string => value.normalize('NFKC').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const denies = new Set(['no', 'none', 'no label', 'no inventory label', 'no campus inventory label', 'there is no label',
  'it has no label', 'does not exist', 'no such label']);

async function digest(code: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code)));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Verifies private answers and enforces participant-specific handover transitions. */
export function createRecoveryWorkflow(
  store: Store, lookupEvidence: EvidenceLookup, options: { now?: () => number; demo?: (lostId: string, foundId: string) => boolean } = {},
): (viewer: string, payload: unknown) => Promise<RecoveryView> {
  const now = options.now ?? Date.now;
  const attempts = new Map<string, AttemptState>();
  const approvals = new Map<string, Approval>();
  const invalidCodes = new Map<string, AttemptState>();
  const meeting = campusLocations.library;
  function log(caseId: string, agent: 'interrogator' | 'handover', message: string): void {
    store.events.push({ id: crypto.randomUUID(), caseId, at: now(), agent,
      type: agent === 'interrogator' ? 'claim_reviewed' : 'handover_updated', message });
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
    const evidence = lookupEvidence(foundId);
    const unmatched: RecoveryView = { role, status: 'unavailable' };
    const approval = approvals.get(foundId);
    if (approval && approval.lostId !== lostId) return unmatched;
    if (approval?.complete) return { role, status: 'complete', meeting };
    const isOwner = approval?.owner === viewer;

    if (action === 'issue') {
      if (!approval || !isOwner || role === 'finder') return unmatched;
      const code = createHandoverCode(crypto.getRandomValues(new Uint8Array(32)));
      const hashed = await digest(code);
      if (approval.complete) return { role, status: 'complete', meeting };
      approval.token = createHandoverToken(hashed, now());
      log(lostId, 'handover', 'An owner-only pickup code was issued.');
      return { role, status: 'verified', meeting, code, expiresAt: approval.token.expiresAt };
    }

    if (action === 'confirm') {
      if (!approval || !approval.token || (!demo && !finder)) return unmatched;
      const hashed = await digest(request.data.code);
      if (approval.complete) return { role, status: 'complete', meeting };
      const recent = invalidCodes.get(claimKey) ?? { failedAttempts: 0 };
      if (!canAttemptClaim(recent, now())) throw new ReportSubmissionError('Pickup confirmation is temporarily locked.');
      const consumed = approval.token && redeemHandoverToken(approval.token, hashed, now());
      if (!consumed) {
        invalidCodes.set(claimKey, recordFailedAttempt(recent, now()));
        throw new ReportSubmissionError('The pickup code is invalid or expired. Ask the owner to issue a fresh code.');
      }
      approval.token = consumed;
      approval.complete = true;
      for (const id of [lostId, foundId]) {
        const item = store.cases.get(id);
        if (item) store.cases.set(id, { ...item, recovered: true });
        log(id, 'handover', 'Pickup confirmed. The item was returned.');
      }
      return { role, status: 'complete', meeting };
    }

    if (approval) return { role, status: 'verified', meeting };
    if (role === 'finder') return { role, status: 'waiting' };
    if (!evidence) return unmatched;

    let attempt = attempts.get(claimKey) ?? { failedAttempts: 0 };
    const at = now();
    if (!canAttemptClaim(attempt, at)) return { role, status: 'locked', attemptsRemaining: 0, retryAt: attempt.lockedUntil };
    if (attempt.lockedUntil !== undefined) attempt = { failedAttempts: 0 };
    if (action === 'verify') {
      const [mark, detail, unwanted] = request.data.answers.map(normalize);
      if (mark === normalize(evidence.mark) && detail === normalize(evidence.detail) && unwanted && denies.has(unwanted)) {
        approvals.set(foundId, { owner: viewer, lostId, complete: false });
        log(lostId, 'interrogator', 'Ownership verified. Pickup is ready to arrange.');
        log(foundId, 'handover', 'The owner was verified and can now arrange pickup.');
        return { role, status: 'verified', meeting };
      }
      attempt = recordFailedAttempt(attempt, at);
      attempts.set(claimKey, attempt);
      log(lostId, 'interrogator', 'Ownership could not be verified on this attempt.');
      if (attempt.lockedUntil) return { role, status: 'locked', attemptsRemaining: 0, retryAt: attempt.lockedUntil };
    }
    return { role, status: 'questions', questions: [...claimQuestions], attemptsRemaining: CLAIM_POLICY.maxAttempts - attempt.failedAttempts };
  };
}
