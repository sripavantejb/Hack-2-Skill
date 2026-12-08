import { tokenDigestSchema } from './schemas';
import { MINUTE_MS } from './time';
import type { HandoverToken } from './types';

export const HANDOVER_TOKEN_POLICY = { bytes: 32, ttlMs: 15 * MINUTE_MS } as const;

/** Encodes 256 bits supplied by a trusted cryptographic random source. */
export function createHandoverCode(randomBytes: Uint8Array): string {
  if (randomBytes.length !== HANDOVER_TOKEN_POLICY.bytes) throw new RangeError('Expected 32 random bytes.');
  return Array.from(randomBytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Builds a verification record from the server-computed SHA-256 digest of the code. */
export function createHandoverToken(digest: string, now: number): HandoverToken {
  return { digest: tokenDigestSchema.parse(digest), expiresAt: now + HANDOVER_TOKEN_POLICY.ttlMs };
}

/** Validates a presented digest against an unredeemed token within its lifetime. */
export function verifyHandoverToken(token: HandoverToken, digest: string, now: number): boolean {
  if (token.redeemedAt !== undefined || now >= token.expiresAt
    || now < token.expiresAt - HANDOVER_TOKEN_POLICY.ttlMs
    || !tokenDigestSchema.safeParse(digest).success) return false;
  let difference = 0;
  for (let index = 0; index < 64; index += 1) {
    difference |= token.digest.charCodeAt(index) ^ digest.charCodeAt(index);
  }
  return difference === 0;
}

/** Returns the consumed record for an atomic repository update, or null on rejection. */
export function redeemHandoverToken(token: HandoverToken, digest: string, now: number): HandoverToken | null {
  return verifyHandoverToken(token, digest, now) ? { ...token, redeemedAt: now } : null;
}
