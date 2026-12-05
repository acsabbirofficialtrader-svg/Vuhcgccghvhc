import { Router, type Response } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../authMiddleware.ts';
import { db, getUserSettings, saveUserSettings } from '../db.ts';
import type { UserSettings } from '../types.ts';

export const settingsRouter = Router();

settingsRouter.get('/settings', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const settings = getUserSettings(req.user!.id);
  res.json({ settings });
});

settingsRouter.put('/settings', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const incoming = req.body as Partial<UserSettings>;
  const current = getUserSettings(req.user!.id);
  const merged: UserSettings = {
    general: { ...current.general, ...(incoming.general ?? {}) },
    appearance: { ...current.appearance, ...(incoming.appearance ?? {}) },
    chat: { ...current.chat, ...(incoming.chat ?? {}) },
    voice: { ...current.voice, ...(incoming.voice ?? {}) },
    image: { ...current.image, ...(incoming.image ?? {}) },
    video: { ...current.video, ...(incoming.video ?? {}) },
    privacy: { ...current.privacy, ...(incoming.privacy ?? {}) },
    notifications: { ...current.notifications, ...(incoming.notifications ?? {}) },
  };
  const saved = saveUserSettings(req.user!.id, merged);
  res.json({ settings: saved });
});

settingsRouter.get('/export', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const settings = getUserSettings(userId);
  const conversations = db
    .prepare('SELECT * FROM conversations WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId);
  const messages = db
    .prepare(
      `SELECT m.* FROM messages m
       INNER JOIN conversations c ON c.id = m.conversation_id
       WHERE c.user_id = ?
       ORDER BY m.created_at ASC`
    )
    .all(userId);
  const files = db
    .prepare('SELECT id, original_name, mime_type, size_bytes, category, created_at FROM files WHERE user_id = ?')
    .all(userId);
  const mediaHistory = db
    .prepare('SELECT * FROM media_history WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId);

  const payload = {
    exportedAt: new Date().toISOString(),
    application: 'Mafia AI',
    user: req.user,
    settings,
    conversations,
    messages,
    files,
    mediaHistory,
  };

  res.setHeader('Content-Type', 'application/json');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="mafia-ai-export-${new Date().toISOString().slice(0, 10)}.json"`
  );
  res.send(JSON.stringify(payload, null, 2));
});
