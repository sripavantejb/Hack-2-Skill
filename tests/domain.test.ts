import { describe, expect, it } from 'vitest';
import { CLAIM_POLICY, canAttemptClaim, recordFailedAttempt } from '../src/domain/claimPolicy';
import { haversineMetres, pathProximity } from '../src/domain/geo';
import { createHandoverCode, createHandoverToken, HANDOVER_TOKEN_POLICY,
  redeemHandoverToken, verifyHandoverToken } from '../src/domain/handoverToken';
import { MATCH_POLICY, scoreMatch } from '../src/domain/scoring';
import { boundingBoxSchema } from '../src/domain/schemas';
import { seedReports } from '../src/services/seedReports';

const now = Date.UTC(2026, 11, 8, 10);
const reports = seedReports(now, 'tester');
const lost = reports.find((item) => item.kind === 'lost' && item.caseNumber === 33);
const found = reports.find((item) => item.kind === 'found' && item.caseNumber === 37);
if (lost?.kind !== 'lost' || found?.kind !== 'found') throw new Error('Missing test fixture.');

describe('matching', () => {
  it('ranks a plausible pair and provides reasons', () => {
    const match = scoreMatch(lost, found);
    expect(match.score).toBeGreaterThanOrEqual(MATCH_POLICY.minimum);
    expect(match.components.visual).toBe(1);
    expect(match.reasons).toContain('Found 0 m from Central Library');
  });

  it('checks category first and rejects equal or earlier found timestamps', () => {
    const other = { ...found, foundAt: lost.lossWindow.end, attributes: { ...found.attributes, category: 'Keys' as const } };
    expect(scoreMatch(lost, other).reasons).toEqual(['The item categories differ.']);
    expect(scoreMatch(lost, { ...found, foundAt: lost.lossWindow.end }).score).toBe(0);
    expect(scoreMatch(lost, { ...found, foundAt: lost.lossWindow.start }).score).toBe(0);
  });

  it('assigns no visual evidence to reports without an image descriptor', () => {
    expect(scoreMatch(lost, { ...found, attributes: { ...found.attributes, imageDescriptor: undefined } })
      .components.visual).toBe(0);
  });

  it('measures distance to a segment, clamping beyond its endpoints', () => {
    const start = { lat: 0, lng: 0, name: 'West' };
    const end = { lat: 0, lng: 0.002, name: 'East' };
    const point = { lat: 0.001, lng: 0.001 };
    const near = pathProximity(point, [start, end]);
    expect(near.kind).toBe('segment');
    expect(near.metres).toBeCloseTo(111.2, 1);
    expect(haversineMetres(point, start)).toBeGreaterThan(near.metres);
    expect(pathProximity({ lat: 0, lng: 0.003 }, [start, end]).kind).toBe('stop');
  });

  it('rejects invalid and out-of-bounds redaction boxes', () => {
    expect(boundingBoxSchema.safeParse({ x: .9, y: .1, width: .2, height: .3 }).success).toBe(false);
    expect(boundingBoxSchema.safeParse({ x: .1, y: .1, width: .2, height: .3 }).success).toBe(true);
  });
});

describe('claim and handover policies', () => {
  it('locks after the third failure and resets only after the lockout', () => {
    let state = { failedAttempts: 0 };
    for (let attempt = 0; attempt < CLAIM_POLICY.maxAttempts; attempt += 1) {
      state = recordFailedAttempt(state, now);
    }
    expect(canAttemptClaim(state, now + CLAIM_POLICY.lockoutMs - 1)).toBe(false);
    expect(recordFailedAttempt(state, now + 1)).toEqual(state);
    expect(recordFailedAttempt(state, now + CLAIM_POLICY.lockoutMs)).toEqual({ failedAttempts: 1 });
  });

  it('rejects wrong and expired tokens and prevents replay after atomic consumption', () => {
    const code = createHandoverCode(new Uint8Array(32).fill(0xaf));
    expect(code).toBe('af'.repeat(32));
    const digest = '1'.repeat(64);
    const token = createHandoverToken(digest, now);
    expect(verifyHandoverToken(token, '2'.repeat(64), now)).toBe(false);
    expect(verifyHandoverToken(token, digest, now + HANDOVER_TOKEN_POLICY.ttlMs)).toBe(false);
    const consumed = redeemHandoverToken(token, digest, now + 1);
    expect(consumed).not.toBeNull();
    expect(consumed && redeemHandoverToken(consumed, digest, now + 2)).toBeNull();
  });
});
