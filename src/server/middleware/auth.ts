import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface AuthenticatedUser {
  readonly uid: string;
  readonly admin: boolean;
}

export interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}

const COOKIE_NAME = 'sherlost-session';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function cookieValue(req: Request): string {
  const raw = req.headers.cookie?.split(';').map((part) => part.trim())
    .find((entry) => entry.startsWith(`${COOKIE_NAME}=`))?.slice(COOKIE_NAME.length + 1);
  return raw ? decodeURIComponent(raw) : '';
}

function signature(id: string, secret: Buffer): Buffer {
  return createHmac('sha256', secret).update(id).digest();
}

function readSession(req: Request, secret: Buffer): string | undefined {
  const match = cookieValue(req).match(/^([a-f0-9]{64})\.([a-f0-9]{64})$/);
  if (!match?.[1] || !match[2]) return undefined;
  const actual = Buffer.from(match[2], 'hex');
  const expected = signature(match[1], secret);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return undefined;
  return match[1];
}

function writeSession(res: Response, secret: Buffer, secure: boolean): string {
  const id = randomBytes(32).toString('hex');
  const value = `${id}.${signature(id, secret).toString('hex')}`;
  res.cookie(COOKIE_NAME, value, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    maxAge: THIRTY_DAYS_MS,
    path: '/',
  });
  return id;
}

/** Keys match only when both buffers are the same length and the same bytes. */
export function secretEquals(provided: string, expected: string): boolean {
  const actual = Buffer.from(provided);
  const wanted = Buffer.from(expected);
  if (actual.length === 0 || actual.length !== wanted.length) return false;
  return timingSafeEqual(actual, wanted);
}

/** Issues or verifies the anonymous session cookie. A bad cookie is replaced. */
export function createAuthMiddleware(options: {
  cookieSecret: Buffer;
  secureCookie?: boolean;
}): {
  attachUser: (req: RequestWithUser, res: Response, next: NextFunction) => void;
  requireAuth: (req: RequestWithUser, res: Response, next: NextFunction) => void;
} {
  function attachUser(req: RequestWithUser, res: Response, next: NextFunction): void {
    const existing = readSession(req, options.cookieSecret);
    const uid = existing ?? writeSession(res, options.cookieSecret, options.secureCookie === true);
    req.user = { uid, admin: false };
    next();
  }

  function requireAuth(req: RequestWithUser, res: Response, next: NextFunction): void {
    if (!req.user) {
      res.status(401).json({ message: 'A session cookie is required.' });
      return;
    }
    next();
  }

  return { attachUser, requireAuth };
}
