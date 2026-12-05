import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type Response } from 'express';
import {
  type AuthenticatedRequest,
  clearSessionCookie,
  createSessionForUser,
  requireAuth,
  setSessionCookie,
} from '../authMiddleware.ts';
import {
  db,
  ensureUserUploadDir,
  getUserSettings,
  hashPassword,
  saveUserSettings,
  toPublicUser,
  defaultSettings,
  verifyPassword,
} from '../db.ts';
import type { UserRecord } from '../types.ts';

export const authRouter = Router();

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

function getFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (cfg.projectId) return cfg.projectId;
    }
  } catch {
    // ignore
  }
  return '';
}

async function fetchGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedGoogleCerts && cachedGoogleCerts.expiresAt > now) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Unable to fetch Google verification certificates.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
  cachedGoogleCerts = { certs, expiresAt: now + ttlMs };
  return certs;
}

async function verifyFirebaseGoogleIdToken(idToken: string): Promise<{
  email: string;
  name: string;
  picture: string;
  sub: string;
}> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid Google ID token format.');
  }
  const [encodedHeader, encodedPayload, encodedSig] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };
  try {
    header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    throw new Error('অবৈধ Google সাইন-ইন টোকেন।');
  }

  const projectId = getFirebaseProjectId();
  if (!projectId) {
    throw new Error('Google authentication configuration is missing on server.');
  }
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Google token signature algorithm.');
  }

  const certs = await fetchGoogleSecureTokenCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Google verification key not found or rotated.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${encodedHeader}.${encodedPayload}`);
  verifier.end();
  const sigBuf = Buffer.from(encodedSig, 'base64url');
  if (!verifier.verify(certPem, sigBuf)) {
    throw new Error('Google ID token signature verification failed.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) {
    throw new Error('Google token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Google token issuer mismatch.');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Google sign-in token expired. Please try again.');
  }
  if (!payload.sub || !payload.email) {
    throw new Error('Google account email is required.');
  }
  if (payload.email_verified === false) {
    throw new Error('Please use a verified Google email address.');
  }

  return {
    email: payload.email.trim().toLowerCase(),
    name: (payload.name || payload.email.split('@')[0] || 'Mafia User').trim(),
    picture: typeof payload.picture === 'string' && payload.picture.startsWith('https://') ? payload.picture : '',
    sub: payload.sub,
  };
}

authRouter.get('/auth/me', (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    res.json({ user: null, settings: null, sessionId: null });
    return;
  }
  const settings = getUserSettings(req.user.id);
  res.json({
    user: req.user,
    settings,
    sessionId: req.sessionId ?? null,
  });
});

authRouter.post('/auth/register', (req: AuthenticatedRequest, res: Response) => {
  const { name, email, password, userGender, honorificStyle } = req.body as {
    name?: string;
    email?: string;
    password?: string;
    userGender?: string;
    honorificStyle?: string;
  };

  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const rawPassword = typeof password === 'string' ? password : '';

  if (!cleanName || cleanName.length < 2) {
    res.status(400).json({ error: 'কমপক্ষে ২ অক্ষরের একটি নাম লিখুন।' });
    return;
  }
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'সঠিক ইমেইল ঠিকানা লিখুন।' });
    return;
  }
  if (rawPassword.length < 6) {
    res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existing) {
    res.status(409).json({ error: 'এই ইমেইল দিয়ে আগেই একটি অ্যাকাউন্ট খোলা হয়েছে।' });
    return;
  }

  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(rawPassword);

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, avatar_url, is_guest, created_at, updated_at)
     VALUES (?, ?, ?, ?, '', 0, ?, ?)`
  ).run(userId, cleanName, cleanEmail, passwordHash, now, now);

  const initialSettings = defaultSettings();
  if (userGender === 'male' || userGender === 'female' || userGender === 'auto') {
    initialSettings.general.userGender = userGender;
  }
  if (honorificStyle === 'friendly' || honorificStyle === 'formal') {
    initialSettings.general.honorificStyle = honorificStyle;
  }

  const settings = saveUserSettings(userId, initialSettings);
  const { sessionId, rawToken } = createSessionForUser(
    userId,
    req.headers['user-agent'] || '',
    req.ip || '',
    settings.privacy.sessionTimeoutDays
  );

  setSessionCookie(req, res, rawToken, settings.privacy.sessionTimeoutDays);

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as UserRecord;
  res.status(201).json({
    user: toPublicUser(userRow),
    settings,
    sessionId,
    token: rawToken,
  });
});

authRouter.post('/auth/login', (req: AuthenticatedRequest, res: Response) => {
  const { email, password } = req.body as { email?: string; password?: string };
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const rawPassword = typeof password === 'string' ? password : '';

  if (!cleanEmail || !rawPassword) {
    res.status(400).json({ error: 'ইমেইল এবং পাসওয়ার্ড দিন।' });
    return;
  }

  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail) as
    | UserRecord
    | undefined;

  if (!userRow || !verifyPassword(rawPassword, userRow.password_hash)) {
    res.status(401).json({ error: 'ইমেইল বা পাসওয়ার্ড সঠিক নয়।' });
    return;
  }

  const settings = getUserSettings(userRow.id);
  const { sessionId, rawToken } = createSessionForUser(
    userRow.id,
    req.headers['user-agent'] || '',
    req.ip || '',
    settings.privacy.sessionTimeoutDays
  );

  setSessionCookie(req, res, rawToken, settings.privacy.sessionTimeoutDays);
  res.json({
    user: toPublicUser(userRow),
    settings,
    sessionId,
    token: rawToken,
  });
});

authRouter.post('/auth/google', async (req: AuthenticatedRequest, res: Response) => {
  const { idToken } = req.body as { idToken?: string };
  if (!idToken || typeof idToken !== 'string') {
    res.status(400).json({ error: 'Google সাইন-ইন টোকেন পাওয়া যায়নি।' });
    return;
  }

  try {
    const verified = await verifyFirebaseGoogleIdToken(idToken);
    const now = new Date().toISOString();

    let userRow = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(verified.email) as UserRecord | undefined;

    if (!userRow) {
      const userId = crypto.randomUUID();
      const randomSecret = crypto.randomBytes(32).toString('hex');
      const passwordHash = hashPassword(randomSecret);
      db.prepare(
        `INSERT INTO users (id, name, email, password_hash, avatar_url, is_guest, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
      ).run(userId, verified.name, verified.email, passwordHash, verified.picture, now, now);

      saveUserSettings(userId, defaultSettings());
      userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as UserRecord;
    } else if (!userRow.avatar_url && verified.picture) {
      db.prepare('UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?').run(
        verified.picture,
        now,
        userRow.id
      );
      userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id) as unknown as UserRecord;
    }

    const settings = getUserSettings(userRow.id);
    const { sessionId, rawToken } = createSessionForUser(
      userRow.id,
      req.headers['user-agent'] || '',
      req.ip || '',
      settings.privacy.sessionTimeoutDays
    );

    setSessionCookie(req, res, rawToken, settings.privacy.sessionTimeoutDays);
    res.json({
      user: toPublicUser(userRow),
      settings,
      sessionId,
      token: rawToken,
    });
  } catch (err) {
    res.status(401).json({
      error:
        err instanceof Error
          ? err.message
          : 'Google অ্যাকাউন্ট যাচাই করা যায়নি। আবার চেষ্টা করুন।',
    });
  }
});

authRouter.post('/auth/guest', (_req: AuthenticatedRequest, res: Response) => {
  res.status(403).json({
    error: 'অ্যাকাউন্ট লগইন বা রেজিস্ট্রেশন আবশ্যক। অনুগ্রহ করে নতুন অ্যাকাউন্ট তৈরি করুন বা সাইন ইন করুন।',
  });
});

authRouter.post('/auth/logout', (req: AuthenticatedRequest, res: Response) => {
  if (req.sessionId) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(req.sessionId);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

authRouter.patch('/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { name, email, avatarUrl } = req.body as {
    name?: string;
    email?: string;
    avatarUrl?: string;
  };

  const current = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as UserRecord | undefined;
  if (!current) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  const nextName = typeof name === 'string' && name.trim().length >= 2 ? name.trim() : current.name;
  let nextEmail = current.email;

  if (typeof email === 'string' && email.trim()) {
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (cleanEmail !== current.email) {
      const taken = db
        .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
        .get(cleanEmail, userId);
      if (taken) {
        res.status(409).json({ error: 'That email address is already in use.' });
        return;
      }
      nextEmail = cleanEmail;
    }
  }

  let nextAvatar = current.avatar_url;
  if (typeof avatarUrl === 'string') {
    const trimmed = avatarUrl.trim();
    if (
      trimmed === '' ||
      trimmed.startsWith('/api/files/') ||
      trimmed.startsWith('data:image/') ||
      trimmed.startsWith('https://')
    ) {
      nextAvatar = trimmed.slice(0, 500000);
    }
  }

  const now = new Date().toISOString();
  db.prepare(
    'UPDATE users SET name = ?, email = ?, avatar_url = ?, updated_at = ? WHERE id = ?'
  ).run(nextName, nextEmail, nextAvatar, now, userId);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as UserRecord;
  res.json({ user: toPublicUser(updated) });
});

authRouter.post('/profile/password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { currentPassword, newPassword, revokeOtherSessions } = req.body as {
    currentPassword?: string;
    newPassword?: string;
    revokeOtherSessions?: boolean;
  };

  const current = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRecord | undefined;
  if (!current) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  if (!current.is_guest) {
    if (!currentPassword || !verifyPassword(currentPassword, current.password_hash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
  }

  if (typeof newPassword !== 'string' || newPassword.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters.' });
    return;
  }

  const nextHash = hashPassword(newPassword);
  const now = new Date().toISOString();
  db.prepare('UPDATE users SET password_hash = ?, is_guest = 0, updated_at = ? WHERE id = ?').run(
    nextHash,
    now,
    userId
  );

  if (revokeOtherSessions && req.sessionId) {
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(userId, req.sessionId);
  }

  res.json({ ok: true });
});

authRouter.get('/sessions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const rows = db
    .prepare(
      `SELECT id, user_agent, ip_address, created_at, last_active_at, expires_at
       FROM sessions WHERE user_id = ? ORDER BY last_active_at DESC`
    )
    .all(userId) as Array<{
    id: string;
    user_agent: string;
    ip_address: string;
    created_at: string;
    last_active_at: string;
    expires_at: string;
  }>;

  res.json({
    sessions: rows.map((row) => ({
      id: row.id,
      userAgent: row.user_agent || 'Web Browser',
      ipAddress: row.ip_address || 'Local',
      createdAt: row.created_at,
      lastActiveAt: row.last_active_at,
      expiresAt: row.expires_at,
      isCurrent: row.id === req.sessionId,
    })),
  });
});

authRouter.delete('/sessions/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const targetId = String(req.params.id);
  db.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?').run(targetId, userId);
  if (targetId === req.sessionId) {
    clearSessionCookie(req, res);
  }
  res.json({ ok: true, revokedCurrent: targetId === req.sessionId });
});

authRouter.delete('/account', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { password } = req.body as { password?: string };

  const current = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRecord | undefined;
  if (!current) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  if (!current.is_guest) {
    if (!password || !verifyPassword(password, current.password_hash)) {
      res.status(401).json({ error: 'Password confirmation failed.' });
      return;
    }
  }

  try {
    const userDir = ensureUserUploadDir(userId);
    if (fs.existsSync(userDir)) {
      fs.rmSync(userDir, { recursive: true, force: true });
    }
  } catch {
    // Continue DB deletion
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  clearSessionCookie(req, res);
  res.json({ ok: true });
});
