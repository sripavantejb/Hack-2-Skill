import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Auth } from 'firebase-admin/auth';

export interface AuthenticatedUser {
  readonly uid: string;
  readonly email?: string;
  readonly admin: boolean;
}

export type VerifyTokenFn = (token: string) => Promise<AuthenticatedUser>;

export interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}

const COOKIE_NAME = 'sherlost-session';

/** Verifies Firebase ID tokens and reads the server-side `admin` custom claim. */
export function createFirebaseTokenVerifier(auth: Auth): VerifyTokenFn {
  return async (token: string) => {
    const decoded = await auth.verifyIdToken(token, true);
    const admin = decoded.admin === true || decoded.role === 'admin';
    return { uid: decoded.uid, ...(decoded.email ? { email: decoded.email } : {}), admin };
  };
}

/** Extracts Firebase Bearer auth, or signed test sessions when TEST_MODE=true. */
export function createAuthMiddleware(options: {
  verifyToken?: VerifyTokenFn;
  cookieSecret: Buffer;
  testMode: boolean;
  origin: string;
}): {
  attachUser: (req: RequestWithUser, res: Response, next: NextFunction) => void;
  requireAuth: (req: RequestWithUser, res: Response, next: NextFunction) => void;
  requireAdmin: (req: RequestWithUser, res: Response, next: NextFunction) => void;
} {
  const digest = (id: string): Buffer => createHmac('sha256', options.cookieSecret).update(id).digest();

  function parseSignedCookie(req: Request): string | undefined {
    const raw = req.headers.cookie?.split(';').map((s) => s.trim())
      .find((entry) => entry.startsWith(`${COOKIE_NAME}=`))?.slice(COOKIE_NAME.length + 1);
    const parts = raw?.match(/^([a-zA-Z0-9-]{4,64})\.([a-f0-9]{64})$/);
    if (!parts?.[1] || !parts[2]) return undefined;
    return timingSafeEqual(digest(parts[1]), Buffer.from(parts[2], 'hex')) ? parts[1] : undefined;
  }

  function attachUser(req: RequestWithUser, res: Response, next: NextFunction): void {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ') && options.verifyToken) {
      const token = authHeader.slice(7).trim();
      void options.verifyToken(token).then((user) => {
        req.user = user;
        next();
      }).catch(() => {
        res.status(401).json({ message: 'Invalid or expired authentication token.' });
      });
      return;
    }

    if (options.testMode) {
      const testUid = typeof req.headers['x-test-user'] === 'string' ? req.headers['x-test-user'].trim() : undefined;
      const cookieUid = parseSignedCookie(req);
      const uid = testUid || cookieUid || randomUUID();
      if (!cookieUid && !testUid) {
        const secure = options.origin.startsWith('https:') ? '; Secure' : '';
        res.append('Set-Cookie', `${COOKIE_NAME}=${uid}.${digest(uid).toString('hex')}; Path=/; HttpOnly; SameSite=Strict${secure}`);
      }
      req.user = { uid, admin: req.headers['x-test-admin'] === 'true' };
      next();
      return;
    }

    next();
  }

  function requireAuth(req: RequestWithUser, res: Response, next: NextFunction): void {
    if (!req.user) {
      res.status(401).json({ message: 'Google sign-in is required.' });
      return;
    }
    next();
  }

  function requireAdmin(req: RequestWithUser, res: Response, next: NextFunction): void {
    if (!req.user?.admin) {
      res.status(403).json({ message: 'Admin privileges are required.' });
      return;
    }
    next();
  }

  return { attachUser, requireAuth, requireAdmin };
}

