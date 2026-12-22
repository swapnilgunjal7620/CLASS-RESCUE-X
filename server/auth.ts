import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { AuthUser, UserRecord, UserRole } from '../src/types/classrescue.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
let warnedMissingSecret = false;

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (process.env.VERCEL) {
    const scope = process.env.VERCEL_PROJECT_ID || process.env.VERCEL_URL;
    if (scope) {
      if (!warnedMissingSecret) {
        warnedMissingSecret = true;
        console.warn('[ClassRescue Auth] SESSION_SECRET is not set. Set it in Vercel Environment Variables for production security.');
      }
      return crypto.createHash('sha256').update(scope).digest('hex');
    }
  }
  return EPHEMERAL_SECRET;
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash, salt: actualSalt };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function sanitizeUser(user: UserRecord): AuthUser {
  const { passwordHash: _h, passwordSalt: _s, ...safe } = user;
  return safe;
}

export function signSessionToken(user: AuthUser): string {
  const payload = {
    sub: user.id,
    role: user.role,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): { sub: string; role: UserRole; exp: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expected = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed.sub || !parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const cookies = cookieHeader.split(';').map((c) => c.trim());
    for (const c of cookies) {
      if (c.startsWith('cr_session=')) {
        return decodeURIComponent(c.slice('cr_session='.length));
      }
    }
  }
  return null;
}

export const ADMIN_ROLES: UserRole[] = [
  'SUPER_ADMIN',
  'COLLEGE_ADMIN',
  'TIMETABLE_COORDINATOR',
  'DEPARTMENT_HEAD',
];

export const MANAGER_ROLES: UserRole[] = [
  'SUPER_ADMIN',
  'COLLEGE_ADMIN',
  'TIMETABLE_COORDINATOR',
];

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export function requireAuth(getUserById: (id: string) => UserRecord | undefined) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = extractTokenFromRequest(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    const user = getUserById(payload.sub);
    if (!user) {
      res.status(401).json({ error: 'User account not found.' });
      return;
    }
    req.user = sanitizeUser(user);
    next();
  };
}

export function requireRoles(allowed: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowed.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. Role ${req.user.role.replace(/_/g, ' ')} does not have permission for this action.`,
      });
      return;
    }
    next();
  };
}
