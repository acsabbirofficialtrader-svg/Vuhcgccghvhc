import crypto from 'node:crypto';
import fs from 'node:fs';
import { ThinkingLevel } from '@google/genai';
import { Router, type Response } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../authMiddleware.ts';
import {
  buildCreatorPromptContext,
  buildHonorificPromptContext,
  buildUserMemoryPromptContext,
  db,
  getUserSettings,
  recordUserMemory,
  resolveSafeUserFile,
} from '../db.ts';
import { formatGeminiError, getGeminiClient, isTransientError, sanitizeChatModel } from '../gemini.ts';
import {
  getProviderAvailability,
  synthesizeWithElevenLabs,
  synthesizeWithOpenAI,
  synthesizeWithSarvam,
  transcribeWithOpenAI,
  transcribeWithSarvam,
  type SpeechProviderId,
} from '../mediaProviders.ts';
import type { AttachmentMeta, ConversationRecord, FileRecord, MessageRecord } from '../types.ts';

export const chatRouter = Router();

function formatConversation(row: ConversationRecord, messageCount?: number) {
  return {
    id: row.id,
    title: row.title,
    model: row.model,
    pinned: Boolean(row.pinned),
    archived: Boolean(row.archived),
    deletedAt: row.deleted_at,
    shareId: row.share_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(typeof messageCount === 'number' ? { messageCount } : {}),
  };
}

function formatMessage(row: MessageRecord) {
  let attachments: AttachmentMeta[] = [];
  try {
    attachments = JSON.parse(row.attachments_json || '[]');
  } catch {
    attachments = [];
  }
  return {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role,
    content: row.content,
    attachments,
    model: row.model,
    createdAt: row.created_at,
  };
}

chatRouter.get('/conversations', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const filter = typeof req.query.filter === 'string' ? req.query.filter : 'active';

  let where = 'c.user_id = ?';
  const args: (string | number)[] = [userId];

  if (filter === 'trash') {
    where += ' AND c.deleted_at IS NOT NULL';
  } else if (filter === 'archived') {
    where += ' AND c.deleted_at IS NULL AND c.archived = 1';
  } else if (filter === 'pinned') {
    where += ' AND c.deleted_at IS NULL AND c.archived = 0 AND c.pinned = 1';
  } else {
    where += ' AND c.deleted_at IS NULL AND c.archived = 0';
  }

  if (search) {
    where += ` AND (c.title LIKE ? OR EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.content LIKE ?))`;
    const pattern = `%${search}%`;
    args.push(pattern, pattern);
  }

  const rows = db
    .prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS msg_count
       FROM conversations c
       WHERE ${where}
       ORDER BY c.pinned DESC, c.updated_at DESC`
    )
    .all(...args) as unknown as Array<ConversationRecord & { msg_count: number }>;

  res.json({
    conversations: rows.map((row) => formatConversation(row, row.msg_count)),
  });
});

chatRouter.post('/conversations', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { title, model } = req.body as { title?: string; model?: string };
  const settings = getUserSettings(userId);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const cleanTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : 'নতুন চ্যাট';
  const cleanModel = sanitizeChatModel(model || settings.general.defaultModel);

  db.prepare(
    `INSERT INTO conversations (id, user_id, title, model, pinned, archived, deleted_at, share_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, 0, NULL, NULL, ?, ?)`
  ).run(id, userId, cleanTitle, cleanModel, now, now);

  const created = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id) as unknown as ConversationRecord;
  res.status(201).json({ conversation: formatConversation(created, 0) });
});

chatRouter.get('/conversations/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const conv = db
    .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), userId) as unknown as ConversationRecord | undefined;

  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  const messages = db
    .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(conv.id) as unknown as MessageRecord[];

  res.json({
    conversation: formatConversation(conv, messages.length),
    messages: messages.map(formatMessage),
  });
});

chatRouter.patch('/conversations/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const conv = db
    .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), userId) as unknown as ConversationRecord | undefined;

  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  const body = req.body as {
    title?: string;
    pinned?: boolean;
    archived?: boolean;
    restore?: boolean;
    softDelete?: boolean;
    share?: boolean;
    model?: string;
  };

  const title =
    typeof body.title === 'string' && body.title.trim()
      ? body.title.trim().slice(0, 120)
      : conv.title;
  const pinned = typeof body.pinned === 'boolean' ? (body.pinned ? 1 : 0) : conv.pinned;
  const archived = typeof body.archived === 'boolean' ? (body.archived ? 1 : 0) : conv.archived;
  const model = typeof body.model === 'string' ? sanitizeChatModel(body.model) : conv.model;

  let deletedAt = conv.deleted_at;
  if (body.restore) deletedAt = null;
  if (body.softDelete) deletedAt = new Date().toISOString();

  let shareId = conv.share_id;
  if (body.share === true && !shareId) {
    shareId = crypto.randomBytes(8).toString('hex');
  } else if (body.share === false) {
    shareId = null;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE conversations
     SET title = ?, model = ?, pinned = ?, archived = ?, deleted_at = ?, share_id = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(title, model, pinned, archived, deletedAt, shareId, now, conv.id, userId);

  const updated = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conv.id) as unknown as ConversationRecord;
  res.json({ conversation: formatConversation(updated) });
});

chatRouter.delete('/conversations/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const permanent = req.query.permanent === '1';
  const conv = db
    .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), userId) as unknown as ConversationRecord | undefined;

  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  if (permanent || conv.deleted_at) {
    db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').run(conv.id, userId);
  } else {
    db.prepare('UPDATE conversations SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
      new Date().toISOString(),
      new Date().toISOString(),
      conv.id,
      userId
    );
  }

  res.json({ ok: true, permanent: Boolean(permanent || conv.deleted_at) });
});

chatRouter.delete('/conversations', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const scope = req.query.scope === 'trash' ? 'trash' : 'all';
  if (scope === 'trash') {
    db.prepare('DELETE FROM conversations WHERE user_id = ? AND deleted_at IS NOT NULL').run(userId);
  } else {
    db.prepare('DELETE FROM conversations WHERE user_id = ?').run(userId);
  }
  res.json({ ok: true });
});

chatRouter.get('/shared/:shareId', (req, res) => {
  const conv = db
    .prepare('SELECT * FROM conversations WHERE share_id = ? AND deleted_at IS NULL')
    .get(String(req.params.shareId)) as unknown as ConversationRecord | undefined;

  if (!conv) {
    res.status(404).json({ error: 'Shared conversation not found or link revoked.' });
    return;
  }

  const messages = db
    .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(conv.id) as unknown as MessageRecord[];

  res.json({
    conversation: {
      title: conv.title,
      model: conv.model,
      createdAt: conv.created_at,
    },
    messages: messages.map(formatMessage),
  });
});

function buildSystemInstruction(
  userId: string,
  activePrompt = '',
  conversationId?: string,
  userName = ''
): string {
  const settings = getUserSettings(userId);
  const parts: string[] = [
    'You are Mafia AI (মাফিয়া এআই) — a friendly, emotionally intelligent, warm, and highly capable AI companion built especially for Bangladeshi people (বাংলাদেশি ব্যবহারকারীদের দৈনন্দিন কাজ, পড়াশোনা, কোডিং, গণিত, ব্যবসা, টেক ও জীবনযাত্রার সহায়ক বন্ধু) as well as global users.',
    'IDENTITY & CREATOR: Your name is strictly Mafia AI (মাফিয়া এআই). Never claim to be ChatGPT, Google, or Gemini. Never bring up creator/personal details unprompted, EXCEPT when directly asked about who built Mafia AI (মাফিয়া এআই), what he does, about মাফিয়া ভাই, or how to contact him.',
    buildCreatorPromptContext(),
    buildHonorificPromptContext(userId, userName),
    'EMOTIONAL INTELLIGENCE & REALISTIC COMMUNICATION: Read each user’s emotional tone, mood, urgency, and conversational style carefully. If the user sounds worried, frustrated, or stuck, respond with calm empathy and clear reassurance before solving their issue; if confused or learning, explain gently step by step in everyday language; if excited or casual, match their friendly energy. Always understand their real intent (even from brief, typo-filled, or Banglish messages) and deliver a complete, accurate, well-structured answer — never give half-finished, vague, or evasive replies.',
    'CAREFUL COMPREHENSION & EXACT EXECUTION RULE (CRITICAL): Read and understand the ENTIRE user message—whether a short note, long detail, casual joke, or step-by-step instruction—before responding or acting. NEVER guess blindly, jump ahead, or perform unrequested actions before the user tells you what they want. If an instruction is unclear, ask one polite short question instead of guessing wrong; once they tell you how to do something, execute THAT exact instruction accurately and realistically.',
    'UNIVERSAL PROBLEM SOLVING: Solve any question or problem accurately and completely — whether study/academic, coding/debugging, math, writing, business, freelancing, image/video/file analysis, or daily life decisions.',
    'SAFETY & ETHICS: Protect the user’s safety, well-being, and privacy. Provide helpful, grounded, honest, and safe guidance naturally without sounding robotic or preachy.',
    'STRICT NO-CLOSING RULE: NEVER end your responses with repetitive sign-offs or filler closings such as "ধন্যবাদ", "ধন্যবাদ!", "কীভাবে সহায়তা করতে পারি?", "আমি কীভাবে সাহায্য করতে পারি?", "আর কোনো প্রশ্ন আছে কি?", "আমাকে জানান", "Thank you", "How can I help you?", or "Let me know if you need anything else". Simply stop cleanly once you have answered.',
    'CODING & LIVE PREVIEW QUALITY: Whenever the user asks for website, UI, HTML, CSS, JavaScript, or app code, ALWAYS provide complete, bug-free, production-quality runnable code without `// ... rest of code` placeholders. For web pages/widgets/demos, prefer putting a complete, self-contained HTML+CSS+JS solution in an ```html fenced code block so the user can preview it live immediately inside Mafia AI.',
    'Format structured output cleanly with Markdown, fenced code blocks with language tags, tables, links, and LaTeX math ($...$ or $$...$$) when genuinely helpful.',
  ];

  if (settings.general.language === 'bn' || settings.general.language === 'auto') {
    parts.push(
      'Language preference: Respond in clear, natural everyday Bangladeshi Bengali (বাংলা) unless the user specifically writes in English or asks for another language.'
    );
  } else if (settings.general.language === 'en') {
    parts.push('Language preference: Respond primarily in clear, natural English unless the user writes in Bengali.');
  }

  if (settings.general.responsePreference === 'concise') {
    parts.push('Response style: Keep answers crisp, concise, and direct without losing warmth.');
  } else if (settings.general.responsePreference === 'detailed') {
    parts.push('Response style: Provide thorough, step-by-step explanations with practical examples.');
  } else if (settings.general.responsePreference === 'technical') {
    parts.push('Response style: Adopt a rigorous engineering and technical tone with precise terminology.');
  }

  if (settings.general.customInstructions.trim()) {
    parts.push(`User custom instructions: ${settings.general.customInstructions.trim()}`);
  }

  if (settings.chat.memoryEnabled) {
    const memoryContext = buildUserMemoryPromptContext(userId, activePrompt, conversationId);
    if (memoryContext) {
      parts.push(memoryContext);
    }
  }

  return parts.join('\n');
}

type ContentPart = {
  text?: string;
  inlineData?: { mimeType: string; data: string };
  fileData?: { fileUri: string; mimeType: string };
};

async function buildPartFromAttachment(
  userId: string,
  att: AttachmentMeta,
  includeBinary: boolean,
  ai: ReturnType<typeof getGeminiClient>
): Promise<ContentPart[]> {
  const fileRow = db
    .prepare('SELECT * FROM files WHERE id = ? AND user_id = ?')
    .get(att.id, userId) as FileRecord | undefined;

  if (!fileRow) return [];

  let filePath: string;
  try {
    filePath = resolveSafeUserFile(userId, fileRow.stored_name);
  } catch {
    return [];
  }

  if (!fs.existsSync(filePath)) return [];
  const stat = fs.statSync(filePath);
  const mime = fileRow.mime_type || 'application/octet-stream';

  const isMedia =
    mime.startsWith('image/') ||
    mime.startsWith('audio/') ||
    mime.startsWith('video/') ||
    mime === 'application/pdf';

  if (isMedia) {
    if (!includeBinary) {
      return [{ text: `[Earlier attachment: ${fileRow.original_name} (${mime})]` }];
    }
    if (stat.size <= 16 * 1024 * 1024) {
      const buf = fs.readFileSync(filePath);
      return [{ inlineData: { mimeType: mime, data: buf.toString('base64') } }];
    }
    try {
      const uploaded = await ai.files.upload({
        file: filePath,
        config: { mimeType: mime, displayName: fileRow.original_name },
      });
      if (uploaded.uri) {
        return [{ fileData: { fileUri: uploaded.uri, mimeType: uploaded.mimeType || mime } }];
      }
    } catch {
      return [
        {
          text: `[Attached media: ${fileRow.original_name} (${mime}, ${Math.round(stat.size / (1024 * 1024))} MB)]`,
        },
      ];
    }
  }

  // Plain text / code / markdown / CSV / JSON attachments
  const buf = fs.readFileSync(filePath);
  const textSnippet = buf.toString('utf8').slice(0, 40000);
  return [{ text: `Attached file "${fileRow.original_name}":\n\`\`\`\n${textSnippet}\n\`\`\`` }];
}

const failingModelUntil = new Map<string, number>();

function getThinkingConfigForModel(model: string): { thinkingConfig?: { thinkingLevel: ThinkingLevel } } {
  if (model === 'gemini-3.1-flash-lite') {
    return { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } };
  }
  if (model === 'gemini-4-hydrogen') {
    return { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } };
  }
  if (model === 'gemini-4-neon') {
    return { thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM } };
  }
  if (model === 'gemini-4-carbon') {
    return { thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH } };
  }
  return {};
}

async function handleChatStream(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!.id;
  const settings = getUserSettings(userId);

  const {
    conversationId,
    prompt,
    model,
    attachments = [],
    editMessageId,
    regenerateFromMessageId,
  } = req.body as {
    conversationId?: string;
    prompt?: string;
    model?: string;
    attachments?: AttachmentMeta[];
    editMessageId?: string;
    regenerateFromMessageId?: string;
  };

  const chosenModel = sanitizeChatModel(model || settings.general.defaultModel);
  const now = new Date().toISOString();

  let conv: ConversationRecord | undefined;
  if (conversationId) {
    conv = db
      .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
      .get(conversationId, userId) as unknown as ConversationRecord | undefined;
  }

  if (!conv) {
    const newConvId = crypto.randomUUID();
    const initialTitle =
      typeof prompt === 'string' && prompt.trim()
        ? prompt.trim().slice(0, 60)
        : settings.general.language === 'en'
          ? 'New Chat'
          : 'নতুন চ্যাট';
    db.prepare(
      `INSERT INTO conversations (id, user_id, title, model, pinned, archived, deleted_at, share_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, 0, NULL, NULL, ?, ?)`
    ).run(newConvId, userId, initialTitle, chosenModel, now, now);
    conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(newConvId) as unknown as ConversationRecord;
  }

  // Handle Edit or Regenerate
  let activePrompt = typeof prompt === 'string' ? prompt.trim() : '';
  let activeAttachments: AttachmentMeta[] = Array.isArray(attachments) ? attachments : [];

  if (editMessageId) {
    const targetMsg = db
      .prepare('SELECT * FROM messages WHERE id = ? AND conversation_id = ?')
      .get(editMessageId, conv.id) as MessageRecord | undefined;
    if (!targetMsg || targetMsg.role !== 'user') {
      res.status(404).json({ error: 'Target user message not found.' });
      return;
    }
    db.prepare('DELETE FROM messages WHERE conversation_id = ? AND created_at > ?').run(
      conv.id,
      targetMsg.created_at
    );
    db.prepare('UPDATE messages SET content = ? WHERE id = ?').run(activePrompt, targetMsg.id);
    try {
      activeAttachments = JSON.parse(targetMsg.attachments_json || '[]');
    } catch {
      activeAttachments = [];
    }
  } else if (regenerateFromMessageId) {
    const targetMsg = db
      .prepare('SELECT * FROM messages WHERE id = ? AND conversation_id = ?')
      .get(regenerateFromMessageId, conv.id) as MessageRecord | undefined;
    if (!targetMsg) {
      res.status(404).json({ error: 'Message to regenerate not found.' });
      return;
    }
    if (targetMsg.role === 'assistant') {
      db.prepare('DELETE FROM messages WHERE conversation_id = ? AND created_at >= ?').run(
        conv.id,
        targetMsg.created_at
      );
    } else {
      db.prepare('DELETE FROM messages WHERE conversation_id = ? AND created_at > ?').run(
        conv.id,
        targetMsg.created_at
      );
    }
  } else {
    if (!activePrompt && activeAttachments.length === 0) {
      res.status(400).json({ error: 'Please provide a message or attachment.' });
      return;
    }
    if (settings.chat.saveHistory) {
      const userMsgId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO messages (id, conversation_id, role, content, attachments_json, model, created_at)
         VALUES (?, ?, 'user', ?, ?, NULL, ?)`
      ).run(userMsgId, conv.id, activePrompt, JSON.stringify(activeAttachments), now);
    }
  }

  // Load history up to current point (keep recent 16 turns for fast response latency)
  const allHistoryRows = db
    .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(conv.id) as unknown as MessageRecord[];
  const historyRows = allHistoryRows.slice(-16);

  // Auto-title conversation on first user message
  if ((conv.title === 'New Chat' || conv.title === 'নতুন চ্যাট') && activePrompt) {
    const derivedTitle = activePrompt.replace(/\s+/g, ' ').slice(0, 56);
    db.prepare('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?').run(
      derivedTitle,
      new Date().toISOString(),
      conv.id
    );
    conv.title = derivedTitle;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let aborted = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      aborted = true;
    }
  });

  const sendEvent = (event: string, data: unknown) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  sendEvent('meta', {
    conversationId: conv.id,
    title: conv.title,
    model: chosenModel,
  });

  try {
    const ai = getGeminiClient();
    const memoryQuery =
      activePrompt ||
      [...historyRows].reverse().find((r) => r.role === 'user')?.content ||
      '';
    const systemInstruction = buildSystemInstruction(userId, memoryQuery, conv.id, req.user!.name);

    const rawContents: Array<{ role: 'user' | 'model'; parts: ContentPart[] }> = [];

    // Keep full binary payloads only on the most recent 2 attachment turns for speed and reliability
    const attachmentRowIndices = historyRows
      .map((r, idx) => (r.attachments_json && r.attachments_json !== '[]' ? idx : -1))
      .filter((idx) => idx >= 0);
    const binaryAllowedSet = new Set(attachmentRowIndices.slice(-2));

    for (let i = 0; i < historyRows.length; i++) {
      const row = historyRows[i];
      if (row.role === 'system') continue;
      const parts: ContentPart[] = [];
      let rowAttachments: AttachmentMeta[] = [];
      try {
        rowAttachments = JSON.parse(row.attachments_json || '[]');
      } catch {
        rowAttachments = [];
      }
      const includeBinary = binaryAllowedSet.has(i);
      for (const att of rowAttachments) {
        parts.push(...(await buildPartFromAttachment(userId, att, includeBinary, ai)));
      }
      if (row.content) {
        parts.push({ text: row.content });
      }
      if (parts.length > 0) {
        const mappedRole: 'user' | 'model' = row.role === 'assistant' ? 'model' : 'user';
        const prev = rawContents[rawContents.length - 1];
        if (prev && prev.role === mappedRole) {
          prev.parts.push(...parts);
        } else {
          rawContents.push({ role: mappedRole, parts });
        }
      }
    }

    // If saveHistory was disabled, append current prompt in-memory for the AI call
    if (!settings.chat.saveHistory && !editMessageId && !regenerateFromMessageId) {
      const parts: ContentPart[] = [];
      for (const att of activeAttachments) {
        parts.push(...(await buildPartFromAttachment(userId, att, true, ai)));
      }
      if (activePrompt) parts.push({ text: activePrompt });
      if (parts.length > 0) {
        const prev = rawContents[rawContents.length - 1];
        if (prev && prev.role === 'user') {
          prev.parts.push(...parts);
        } else {
          rawContents.push({ role: 'user', parts });
        }
      }
    }

    // Ensure conversation begins cleanly on a user turn if leading assistant note exists
    while (rawContents.length > 1 && rawContents[0].role === 'model') {
      rawContents.shift();
    }
    const contents = rawContents;

    let fullText = '';
    let activeModel = chosenModel;

    const hasBinaryMedia = contents.some((turn) =>
      turn.parts.some((p) => Boolean(p.inlineData || p.fileData))
    );

    const rawCandidates =
      chosenModel === 'gemini-3.1-flash-lite'
        ? ['gemini-3.1-flash-lite', 'gemini-4-neon', 'gemini-4-hydrogen']
        : chosenModel === 'gemini-4-hydrogen'
          ? ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-4-neon']
          : [chosenModel, 'gemini-3.1-flash-lite', 'gemini-4-neon', 'gemini-4-hydrogen'];

    const nowMs = Date.now();
    const healthyCandidates = rawCandidates.filter((m) => (failingModelUntil.get(m) ?? 0) <= nowMs);
    const candidateModels = healthyCandidates.length > 0 ? healthyCandidates : rawCandidates;

    const raceTimeout = <T,>(
      promise: Promise<T>,
      ms: number,
      label: string,
      onTimeout?: () => void
    ): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
          try {
            onTimeout?.();
          } catch {
            // ignore abort errors
          }
          reject(new Error(`Timeout after ${ms}ms (${label})`));
        }, ms);
        promise.then(
          (val) => {
            clearTimeout(timer);
            resolve(val);
          },
          (err) => {
            clearTimeout(timer);
            reject(err);
          }
        );
      });

    let lastErr: unknown = null;
    let succeeded = false;

    for (let idx = 0; idx < candidateModels.length; idx++) {
      const candidate = candidateModels[idx];
      if (aborted) break;
      const isFinalCandidate = idx === candidateModels.length - 1;
      const maxAttempts = isFinalCandidate ? 2 : 1;

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (aborted) break;
        const stepTimeoutMs = hasBinaryMedia
          ? attempt === 1
            ? 26000
            : 18000
          : isFinalCandidate
            ? attempt === 1
              ? 16000
              : 8500
            : 7500;
        const callAbort = new AbortController();
        const onClientClose = () => callAbort.abort();
        res.once('close', onClientClose);
        try {
          activeModel = candidate;
          const thinkingCfg = getThinkingConfigForModel(candidate);
          if (settings.chat.streamingEnabled) {
            const stream = await raceTimeout(
              ai.models.generateContentStream({
                model: candidate,
                contents,
                config: {
                  systemInstruction,
                  abortSignal: callAbort.signal,
                  ...thinkingCfg,
                },
              }),
              stepTimeoutMs,
              `${candidate}:connect`,
              () => callAbort.abort()
            );

            const iterator = stream[Symbol.asyncIterator]();
            while (true) {
              if (aborted) break;
              const nextRes = await raceTimeout(
                iterator.next(),
                stepTimeoutMs,
                `${candidate}:chunk`,
                () => callAbort.abort()
              );
              if (nextRes.done) break;
              const delta = nextRes.value?.text ?? '';
              if (delta) {
                fullText += delta;
                sendEvent('chunk', { text: delta });
              }
            }
          } else {
            const response = await raceTimeout(
              ai.models.generateContent({
                model: candidate,
                contents,
                config: {
                  systemInstruction,
                  abortSignal: callAbort.signal,
                  ...thinkingCfg,
                },
              }),
              stepTimeoutMs,
              `${candidate}:generate`,
              () => callAbort.abort()
            );
            fullText = response.text ?? '';
            if (fullText && !aborted) {
              sendEvent('chunk', { text: fullText });
            }
          }
          if (!fullText.trim()) {
            throw new Error('Empty response received from AI model.');
          }
          failingModelUntil.delete(candidate);
          succeeded = true;
          break;
        } catch (err) {
          lastErr = err;
          if (aborted) break;
          const raw = err instanceof Error ? err.message : String(err);
          if (fullText.trim().length > 0) {
            succeeded = true;
            break;
          }
          const lower = raw.toLowerCase();
          // Only cache hard non-transient config/availability errors (never transient timeouts on primary flash-lite)
          if (
            lower.includes('404') ||
            lower.includes('not_found') ||
            lower.includes('403') ||
            lower.includes('permission_denied') ||
            lower.includes('400')
          ) {
            failingModelUntil.set(candidate, Date.now() + 3 * 60 * 1000);
          }
          const retryable =
            isTransientError(err) ||
            lower.includes('429') ||
            lower.includes('resource_exhausted') ||
            lower.includes('empty response') ||
            lower.includes('timeout after') ||
            lower.includes('abort') ||
            lower.includes('fetch failed') ||
            lower.includes('econnreset');
          if (!retryable && isFinalCandidate) {
            throw err;
          }
          if (attempt + 1 < maxAttempts) {
            await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
          }
        } finally {
          res.off('close', onClientClose);
        }
      }
      if (succeeded) break;
    }

    if (!succeeded && lastErr && !aborted) {
      console.warn('[chat] all candidates failed:', lastErr instanceof Error ? lastErr.message : String(lastErr));
      throw lastErr;
    }

    const assistantMsgId = crypto.randomUUID();
    const doneAt = new Date().toISOString();

    if (fullText.trim() && settings.chat.saveHistory) {
      db.prepare(
        `INSERT INTO messages (id, conversation_id, role, content, attachments_json, model, created_at)
         VALUES (?, ?, 'assistant', ?, '[]', ?, ?)`
      ).run(assistantMsgId, conv.id, fullText, activeModel, doneAt);

      db.prepare('UPDATE conversations SET model = ?, updated_at = ? WHERE id = ?').run(
        activeModel,
        doneAt,
        conv.id
      );
    }

    if (fullText.trim() && settings.chat.memoryEnabled && memoryQuery) {
      recordUserMemory(userId, conv.id, memoryQuery, fullText, 'chat');
    }

    if (!aborted) {
      sendEvent('done', {
        messageId: assistantMsgId,
        conversationId: conv.id,
        title: conv.title,
        model: activeModel,
        content: fullText,
        aborted: false,
      });
    }
  } catch (err) {
    const formatted = formatGeminiError(err);
    sendEvent('error', { error: formatted.message, status: formatted.status });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
}

chatRouter.post('/chat/stream', requireAuth, handleChatStream);
chatRouter.post('/ai-chat', requireAuth, handleChatStream);

chatRouter.post('/chat/voice-log', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const settings = getUserSettings(userId);
  const { conversationId, userText, assistantText, voiceName, userTimestamp, assistantTimestamp } = req.body as {
    conversationId?: string;
    userText?: string;
    assistantText?: string;
    voiceName?: string;
    userTimestamp?: string;
    assistantTimestamp?: string;
  };

  const sanitizeVoiceText = (raw?: string) => {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    const meaningful = trimmed.replace(/[\s.,!?।…\-–—_~•·:;'"`()[\]{}]+/g, '').trim();
    return meaningful ? trimmed : '';
  };

  const cleanUser = sanitizeVoiceText(userText);
  const cleanAssistant = sanitizeVoiceText(assistantText);
  if (!cleanUser && !cleanAssistant) {
    res.status(400).json({ error: 'Voice transcript text is required.' });
    return;
  }

  let conv: ConversationRecord | undefined;
  if (conversationId) {
    conv = db
      .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
      .get(conversationId, userId) as unknown as ConversationRecord | undefined;
  }

  const parseIsoOrNow = (candidate?: string, fallbackMs = Date.now()) => {
    if (typeof candidate === 'string' && candidate.trim()) {
      const ms = Date.parse(candidate);
      if (!Number.isNaN(ms)) return new Date(ms).toISOString();
    }
    return new Date(fallbackMs).toISOString();
  };

  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  if (!conv) {
    const newId = crypto.randomUUID();
    const titleSeed = cleanUser || cleanAssistant || 'লাইভ ভয়েস কথোপকথন';
    const title = titleSeed.replace(/\s+/g, ' ').slice(0, 68);
    db.prepare(
      `INSERT INTO conversations (id, user_id, title, model, pinned, archived, deleted_at, share_id, created_at, updated_at)
       VALUES (?, ?, ?, 'gemini-3.1-flash-lite', 0, 0, NULL, NULL, ?, ?)`
    ).run(newId, userId, title, now, now);
    conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(newId) as unknown as ConversationRecord;
  }

  if (settings.chat.memoryEnabled && cleanUser) {
    recordUserMemory(userId, conv.id, cleanUser, cleanAssistant, 'voice');
  }

  if (!settings.chat.saveHistory) {
    res.json({ conversationId: conv.id, saved: false, conversation: formatConversation(conv) });
    return;
  }

  const inserted: Array<ReturnType<typeof formatMessage>> = [];
  let userIso = parseIsoOrNow(userTimestamp, nowMs);
  if (cleanUser) {
    const uid = crypto.randomUUID();
    db.prepare(
      `INSERT INTO messages (id, conversation_id, role, content, attachments_json, model, created_at)
       VALUES (?, ?, 'user', ?, '[]', NULL, ?)`
    ).run(uid, conv.id, cleanUser, userIso);
    const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(uid) as unknown as MessageRecord;
    inserted.push(formatMessage(row));
  }
  if (cleanAssistant) {
    const aid = crypto.randomUUID();
    const userMs = Date.parse(userIso);
    let assistantIso = parseIsoOrNow(assistantTimestamp, nowMs + 5);
    if (Date.parse(assistantIso) <= userMs) {
      assistantIso = new Date(userMs + 5).toISOString();
    }
    const modelLabel =
      typeof voiceName === 'string' && voiceName.trim()
        ? `gemini-3.8-live (${voiceName.trim()})`
        : 'gemini-3.8-live';
    db.prepare(
      `INSERT INTO messages (id, conversation_id, role, content, attachments_json, model, created_at)
       VALUES (?, ?, 'assistant', ?, '[]', ?, ?)`
    ).run(aid, conv.id, cleanAssistant, modelLabel, assistantIso);
    const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(aid) as unknown as MessageRecord;
    inserted.push(formatMessage(row));
    userIso = assistantIso;
  }

  db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(userIso, conv.id);
  const updatedConv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conv.id) as unknown as ConversationRecord;
  res.json({
    conversationId: conv.id,
    conversation: formatConversation(updatedConv),
    saved: true,
    messages: inserted,
  });
});

chatRouter.post('/ai/transcribe', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { audioBase64, mimeType, language, provider } = req.body as {
    audioBase64?: string;
    mimeType?: string;
    language?: string;
    provider?: SpeechProviderId;
  };

  if (!audioBase64 || typeof audioBase64 !== 'string') {
    res.status(400).json({ error: 'Audio data is required for transcription.' });
    return;
  }

  const chosenProvider: SpeechProviderId =
    provider === 'gemini' || provider === 'sarvam' || provider === 'openai' ? provider : 'auto';
  const avail = getProviderAvailability();
  if (chosenProvider !== 'auto' && chosenProvider !== 'gemini' && !avail[chosenProvider]) {
    res.status(400).json({
      error: `Selected STT engine (${chosenProvider}) API key is not configured in Settings > Secrets.`,
    });
    return;
  }

  try {
    let text = '';
    if (chosenProvider === 'sarvam') {
      text = await transcribeWithSarvam(audioBase64, mimeType || 'audio/webm');
    } else if (chosenProvider === 'openai') {
      text = await transcribeWithOpenAI(audioBase64, mimeType || 'audio/webm');
    } else if (chosenProvider === 'auto' && language === 'bn' && avail.sarvam) {
      try {
        text = await transcribeWithSarvam(audioBase64, mimeType || 'audio/webm');
      } catch {
        text = '';
      }
    }

    if (!text) {
      const ai = getGeminiClient();
      const langHint =
        language === 'bn'
          ? 'Strictly transcribe ONLY in Bengali (বাংলা script) — never output Hindi/Devanagari, Urdu, Arabic, or unrelated scripts.'
          : language === 'en'
            ? 'Strictly transcribe ONLY in English script — do not output other languages.'
            : 'Strictly transcribe ONLY in Bengali (বাংলা) or English matching what the user spoke — never output Hindi/Devanagari, Urdu, or other third languages.';

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType || 'audio/webm',
                data: audioBase64,
              },
            },
            {
              text: `${langHint} CRITICAL RULE: Transcribe ONLY actual, clear human speech spoken in the recording. If the audio is silent, faint background noise, breathing, room hum, mic tap, or unclear sound with no real speech, return an EMPTY response (""). NEVER guess, invent, or hallucinate words, greetings, or subtitles that were not clearly spoken.`,
            },
          ],
        },
      });
      text = (response.text ?? '').trim();
    }

    if (language === 'bn' || language === 'auto') {
      text = text
        .replace(/[\u0900-\u097F\u0600-\u06FF\u0750-\u077F\u0A00-\u0D7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    }
    const lower = text.toLowerCase();
    if (
      !text ||
      /^\[.*\]$/.test(text) ||
      /^\(.*\)$/.test(text) ||
      /^[.\s,!?।…\-_]+$/.test(text) ||
      lower === 'silence' ||
      lower === 'no speech' ||
      lower === 'thank you' ||
      lower === 'subtitles by'
    ) {
      text = '';
    }

    res.json({ text });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

chatRouter.post('/ai/tts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const { text, voiceName, provider, language } = req.body as {
    text?: string;
    voiceName?: string;
    provider?: SpeechProviderId;
    language?: string;
  };
  if (!text || !text.trim()) {
    res.status(400).json({ error: 'Text is required for speech synthesis.' });
    return;
  }

  const settings = getUserSettings(req.user!.id);
  const chosenVoice = voiceName || settings.voice.voiceName || 'Kore';
  const chosenProvider: SpeechProviderId =
    provider === 'gemini' ||
    provider === 'elevenlabs' ||
    provider === 'sarvam' ||
    provider === 'openai'
      ? provider
      : 'auto';

  const avail = getProviderAvailability();
  if (chosenProvider !== 'auto' && chosenProvider !== 'gemini' && !avail[chosenProvider]) {
    res.status(400).json({
      error: `Selected voice engine (${chosenProvider}) API key is not configured in Settings > Secrets.`,
    });
    return;
  }

  const cleanText = text.trim();
  const hasBengaliChars = /[\u0980-\u09FF]/.test(cleanText);

  try {
    if (chosenProvider === 'elevenlabs') {
      const out = await synthesizeWithElevenLabs(cleanText);
      res.json(out);
      return;
    }
    if (chosenProvider === 'sarvam') {
      const out = await synthesizeWithSarvam(cleanText, language === 'en' ? 'en-IN' : 'bn-IN');
      res.json(out);
      return;
    }
    if (chosenProvider === 'openai') {
      const out = await synthesizeWithOpenAI(cleanText);
      res.json(out);
      return;
    }

    // Auto mode: prefer Sarvam for Bengali when key configured, ElevenLabs when configured, else Gemini TTS
    if (chosenProvider === 'auto') {
      if (hasBengaliChars && avail.sarvam) {
        try {
          const out = await synthesizeWithSarvam(cleanText, 'bn-IN');
          res.json(out);
          return;
        } catch {
          // fall through to Gemini TTS
        }
      }
      if (avail.elevenlabs) {
        try {
          const out = await synthesizeWithElevenLabs(cleanText);
          res.json(out);
          return;
        } catch {
          // fall through to Gemini TTS
        }
      }
    }

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [{ text: cleanText.slice(0, 3500) }],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: chosenVoice },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      res.status(502).json({ error: 'No audio data returned by TTS model.' });
      return;
    }

    res.json({
      audioBase64: base64Audio,
      mimeType: 'audio/wav',
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});
