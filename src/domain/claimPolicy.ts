import { HOUR_MS, MINUTE_MS } from './time';

export const CLAIM_POLICY = {
  maxAttempts: 2,
  lockoutMs: 30 * MINUTE_MS,
  suspiciousDistinctItems24h: 3,
  suspiciousWindowMs: 24 * HOUR_MS,
} as const;

export type AttemptState = { failedAttempts: number; lockedUntil?: number };

/** Determines whether a new ownership attempt is allowed at the supplied instant. */
export function canAttemptClaim(state: AttemptState, now: number): boolean {
  return state.lockedUntil === undefined ? state.failedAttempts < CLAIM_POLICY.maxAttempts : now >= state.lockedUntil;
}

/** Records a failed attempt, respecting an active lock and resetting an expired one. */
export function recordFailedAttempt(state: AttemptState, now: number): AttemptState {
  if (!canAttemptClaim(state, now)) return state;
  const failedAttempts = (state.lockedUntil === undefined ? state.failedAttempts : 0) + 1;
  return failedAttempts >= CLAIM_POLICY.maxAttempts
    ? { failedAttempts, lockedUntil: now + CLAIM_POLICY.lockoutMs }
    : { failedAttempts };
}

/** Flags a user who attempts to claim more than three distinct found items within 24 hours. */
export function isSuspiciousClaimant(recentFoundIds: readonly string[], candidateFoundId: string): boolean {
  const distinct = new Set(recentFoundIds);
  distinct.add(candidateFoundId);
  return distinct.size > CLAIM_POLICY.suspiciousDistinctItems24h;
}
