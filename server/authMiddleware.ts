import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, hashToken, toPublicUser } from './db.ts';
import type { PublicUser, UserRecord } from './types.ts';

export const SESSION_COOKIE_NAME = 'sweetex_session';

export interface AuthenticatedRequest extends Request {
  user?: PublicUser;
  sessionId?: string;
}

function isSecureContextReq(req: Request): boolean {
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString();
  const isLocalhost = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  return (
    req.secure ||
    req.protocol === 'https' ||
    String(req.headers['x-forwarded-proto'] || '').includes('https') ||
    String(req.headers.origin || '').startsWith('https://') ||
    !isLocalhost
  );
}

export function setSessionCookie(req: Request, res: Response, rawToken: string, maxAgeDays = 30): void {
  const isHttps = isSecureContextReq(req);

  const maxAgeSeconds = Math.max(1, maxAgeDays) * 24 * 60 * 60;
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];

  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = isSecureContextReq(req);

  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];

  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.setHeader('Set-Cookie', parts.join('; '));
}

export function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function createSessionForUser(
  userId: string,
  userAgent: string,
  ipAddress: string,
  timeoutDays = 30
): { sessionId: string; rawToken: string } {
  const sessionId = crypto.randomUUID();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expires = new Date(now.getTime() + Math.max(1, timeoutDays) * 24 * 60 * 60 * 1000);

  db.prepare(
    `INSERT INTO sessions (id, token_hash, user_id, user_agent, ip_address, created_at, last_active_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    sessionId,
    tokenHash,
    userId,
    userAgent.slice(0, 240),
    ipAddress.slice(0, 80),
    now.toISOString(),
    now.toISOString(),
    expires.toISOString()
  );

  return { sessionId, rawToken };
}

export function resolveSessionFromHeaders(headers: {
  cookie?: string;
  authorization?: string;
}): { user: PublicUser; sessionId: string } | null {
  let rawToken = '';
  const auth = headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    rawToken = auth.slice(7).trim();
  }
  if (!rawToken) {
    const cookies = parseCookieHeader(headers.cookie);
    rawToken = cookies[SESSION_COOKIE_NAME] || '';
  }
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const sessionRow = db
    .prepare('SELECT id, user_id, expires_at FROM sessions WHERE token_hash = ?')
    .get(tokenHash) as { id: string; user_id: string; expires_at: string } | undefined;

  if (!sessionRow) return null;
  if (new Date(sessionRow.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionRow.id);
    return null;
  }

  const userRow = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(sessionRow.user_id) as UserRecord | undefined;

  if (!userRow) return null;

  db.prepare('UPDATE sessions SET last_active_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    sessionRow.id
  );

  return {
    user: toPublicUser(userRow),
    sessionId: sessionRow.id,
  };
}

export function attachAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const resolved = resolveSessionFromHeaders({
    cookie: req.headers.cookie,
    authorization: req.headers.authorization,
  });
  if (resolved) {
    req.user = resolved.user;
    req.sessionId = resolved.sessionId;
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }

  // CSRF defense for cookie-authenticated mutating requests
  const method = req.method.toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !req.headers.authorization) {
    const hasCustomHeader = req.headers['x-requested-with'] === 'SWEETEX';
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
    let originMatches = false;
    if (origin && host) {
      try {
        originMatches = new URL(origin).host === host;
      } catch {
        originMatches = false;
      }
    }
    if (!hasCustomHeader && !originMatches) {
      res.status(403).json({ error: 'Cross-site request verification failed.' });
      return;
    }
  }

  next();
}
