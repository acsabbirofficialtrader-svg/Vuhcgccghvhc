import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type Response } from 'express';
import multer from 'multer';
import { type AuthenticatedRequest, requireAuth } from '../authMiddleware.ts';
import { db, ensureUserUploadDir, resolveSafeUserFile } from '../db.ts';
import type { FileRecord } from '../types.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 80 * 1024 * 1024, // 80 MB limit
  },
});

export const filesRouter = Router();

function inferCategory(mime: string): string {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return 'document';
}

export function saveBufferAsUserFile(params: {
  userId: string;
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  category?: string;
  metadata?: Record<string, unknown>;
}): FileRecord {
  const id = crypto.randomUUID();
  const ext = path.extname(params.originalName) || '.bin';
  const safeExt = ext.replace(/[^a-zA-Z0-9.]/g, '').slice(0, 10) || '.bin';
  const storedName = `${id}${safeExt}`;
  const fullPath = resolveSafeUserFile(params.userId, storedName);
  ensureUserUploadDir(params.userId);
  fs.writeFileSync(fullPath, params.buffer);

  const now = new Date().toISOString();
  const category = params.category || inferCategory(params.mimeType);

  db.prepare(
    `INSERT INTO files (id, user_id, original_name, stored_name, mime_type, size_bytes, category, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.userId,
    params.originalName.slice(0, 180),
    storedName,
    params.mimeType,
    params.buffer.length,
    category,
    JSON.stringify(params.metadata ?? {}),
    now
  );

  return db.prepare('SELECT * FROM files WHERE id = ?').get(id) as unknown as FileRecord;
}

filesRouter.post(
  '/files/upload',
  requireAuth,
  upload.single('file'),
  (req: AuthenticatedRequest, res: Response) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No file provided.' });
      return;
    }

    const category =
      typeof req.body?.category === 'string' && req.body.category
        ? req.body.category
        : inferCategory(file.mimetype);

    const record = saveBufferAsUserFile({
      userId: req.user!.id,
      buffer: file.buffer,
      originalName: file.originalname || 'upload.bin',
      mimeType: file.mimetype || 'application/octet-stream',
      category,
    });

    res.status(201).json({
      file: {
        id: record.id,
        name: record.original_name,
        mimeType: record.mime_type,
        sizeBytes: record.size_bytes,
        category: record.category,
        url: `/api/files/${record.id}`,
        createdAt: record.created_at,
      },
    });
  }
);

filesRouter.get('/files', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const category = typeof req.query.category === 'string' ? req.query.category : '';

  const rows = (
    category && category !== 'all'
      ? db
          .prepare('SELECT * FROM files WHERE user_id = ? AND category = ? ORDER BY created_at DESC')
          .all(userId, category)
      : db.prepare('SELECT * FROM files WHERE user_id = ? ORDER BY created_at DESC').all(userId)
  ) as unknown as FileRecord[];

  res.json({
    files: rows.map((row) => ({
      id: row.id,
      name: row.original_name,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      category: row.category,
      url: `/api/files/${row.id}`,
      createdAt: row.created_at,
    })),
  });
});

filesRouter.get('/files/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const row = db
    .prepare('SELECT * FROM files WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), userId) as FileRecord | undefined;

  if (!row) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }

  let filePath: string;
  try {
    filePath = resolveSafeUserFile(userId, row.stored_name);
  } catch {
    res.status(400).json({ error: 'Invalid file reference.' });
    return;
  }

  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Stored file is missing on disk.' });
    return;
  }

  res.setHeader('Content-Type', row.mime_type || 'application/octet-stream');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  if (req.query.download === '1') {
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${row.original_name.replace(/"/g, '')}"`
    );
  }
  res.sendFile(filePath);
});

filesRouter.delete('/files/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const row = db
    .prepare('SELECT * FROM files WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), userId) as FileRecord | undefined;

  if (!row) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }

  try {
    const filePath = resolveSafeUserFile(userId, row.stored_name);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Continue DB cleanup
  }

  db.prepare('DELETE FROM files WHERE id = ? AND user_id = ?').run(row.id, userId);
  res.json({ ok: true });
});
