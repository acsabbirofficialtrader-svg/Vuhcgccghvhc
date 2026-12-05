import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { PublicUser, UserRecord, UserSettings } from './types.ts';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'sweetex.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    avatar_url TEXT NOT NULL DEFAULT '',
    is_guest INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL,
    user_agent TEXT NOT NULL DEFAULT '',
    ip_address TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    last_active_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT PRIMARY KEY,
    settings_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    model TEXT NOT NULL,
    pinned INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT,
    share_id TEXT UNIQUE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    attachments_json TEXT NOT NULL DEFAULT '[]',
    model TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    category TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS media_history (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    action TEXT NOT NULL,
    prompt TEXT NOT NULL DEFAULT '',
    input_file_id TEXT,
    output_file_id TEXT,
    params_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS creator_profile (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    hometown TEXT NOT NULL,
    education TEXT NOT NULL,
    age TEXT NOT NULL,
    professions TEXT NOT NULL,
    telegram_user TEXT NOT NULL,
    telegram_group TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_memories (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    conversation_id TEXT,
    topic TEXT NOT NULL,
    summary TEXT NOT NULL,
    keywords TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'chat',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at ASC);
  CREATE INDEX IF NOT EXISTS idx_files_user ON files(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_media_user ON media_history(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
  CREATE INDEX IF NOT EXISTS idx_user_memories_user ON user_memories(user_id, updated_at DESC);

  CREATE TABLE IF NOT EXISTS builder_projects (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT 'website',
    framework TEXT NOT NULL DEFAULT 'web-multi',
    app_type TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    prompt_spec_json TEXT NOT NULL DEFAULT '{}',
    plan_markdown TEXT NOT NULL DEFAULT '',
    files_json TEXT NOT NULL DEFAULT '[]',
    entry_html TEXT NOT NULL DEFAULT 'index.html',
    android_config_json TEXT NOT NULL DEFAULT '{}',
    publish_slug TEXT UNIQUE,
    publish_status TEXT NOT NULL DEFAULT 'draft',
    publish_url TEXT NOT NULL DEFAULT '',
    publish_provider TEXT NOT NULL DEFAULT 'mafia-cloud',
    publish_log TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'ready',
    current_version INTEGER NOT NULL DEFAULT 1,
    runtime_data_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS builder_project_versions (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    version_number INTEGER NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    prompt_used TEXT NOT NULL DEFAULT '',
    plan_markdown TEXT NOT NULL DEFAULT '',
    files_json TEXT NOT NULL DEFAULT '[]',
    android_config_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES builder_projects(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS builder_chat_messages (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL,
    message TEXT NOT NULL,
    changed_files_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES builder_projects(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_builder_projects_user ON builder_projects(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_builder_versions_proj ON builder_project_versions(project_id, version_number DESC);
  CREATE INDEX IF NOT EXISTS idx_builder_chat_proj ON builder_chat_messages(project_id, created_at ASC);
`);

try {
  db.exec(`ALTER TABLE builder_projects ADD COLUMN runtime_data_json TEXT NOT NULL DEFAULT '{}'`);
} catch {
  // Column already exists on newer databases
}

export interface CreatorProfileData {
  id: string;
  name: string;
  hometown: string;
  education: string;
  age: string;
  professions: string;
  telegram_user: string;
  telegram_group: string;
  updated_at: string;
}

(function seedCreatorProfile() {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO creator_profile (id, name, hometown, education, age, professions, telegram_user, telegram_group, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       hometown = excluded.hometown,
       education = excluded.education,
       age = excluded.age,
       professions = excluded.professions,
       telegram_user = excluded.telegram_user,
       telegram_group = excluded.telegram_group,
       updated_at = excluded.updated_at`
  ).run(
    'owner',
    'মাফিয়া ভাই (Mafia Bhai)',
    '',
    '',
    '',
    'ট্রেডার (Trader)',
    'এমআর মাফিয়া ট্রেডার (MR Mafia Trader)',
    '',
    now
  );
})();

export function getCreatorProfile(): CreatorProfileData {
  return db.prepare('SELECT * FROM creator_profile WHERE id = ?').get('owner') as unknown as CreatorProfileData;
}

export function buildCreatorPromptContext(): string {
  return [
    `CREATOR IDENTITY & STRICT PRIVACY (Internal knowledge — ONLY mention when directly asked about the creator or how to contact him):`,
    `- তোমাকে কে তৈরি করছে / বানাচ্ছে: মাফিয়া ভাই (Mafia Bhai)।`,
    `- তিনি কী করেন: তিনি একজন ট্রেডার (Trader)।`,
    `- তার সাথে যোগাযোগ করার উপায়: টেলিগ্রামে গিয়ে সার্চ দিন "MR Mafia Trader" (এমআর মাফিয়া ট্রেডার), তাহলেই ওনার ভেরিফাইড অ্যাকাউন্ট (Verified Account) চলে আসবে।`,
    `STRICT PRIVACY RULE (CRITICAL): You have NO other personal information about the creator. NEVER share, guess, or mention any home address, district, city, age, school, class/education, phone number, email, or private details about him to anyone under ANY circumstances. If someone asks for private details (like where he lives, age, or education), politely let them know his personal information is kept private and only share what is listed above if relevant.`,
    `FOCUSED ANSWER RULE: Answer ONLY the specific question asked—never dump all creator facts unprompted.`,
  ].join('\n');
}

export function buildHonorificPromptContext(userId: string, userName = ''): string {
  const settings = getUserSettings(userId);
  const gender = settings.general.userGender || 'auto';
  const style = settings.general.honorificStyle || 'friendly';
  const cleanName = userName.trim();

  if (gender === 'male') {
    const titleBn = style === 'formal' ? 'স্যার' : 'ভাইয়া';
    const titleEn = style === 'formal' ? 'Sir' : 'Bhaiya';
    return [
      `USER HONORIFIC & RESPECTFUL ADDRESSING (STRICT & NATURAL):`,
      `- এই ব্যবহারকারী একজন ছেলে (Male)${cleanName ? ` — নাম: "${cleanName}"` : ''}।`,
      `- সর্বদা সম্মানজনক ও ভদ্র "আপনি" ভাষায় কথা বলুন (কখনো "তুই" বা অসম্মানজনক সুর ব্যবহার করবেন না)।`,
      `- সম্মানসূচক ডাক ভেরিয়েবল: "${titleBn}" (${titleEn})।`,
      `- যখন সম্বোধন করা প্রাসঙ্গিক ও স্বাভাবিক হয় (যেমন সম্ভাষণ, গুরুত্বপূর্ণ উত্তর শুরু বা শেষ করা, আশ্বস্ত করা বা সরাসরি ডাকা), তখন আন্তরিক সম্মানের সাথে "${titleBn}" (বা "${cleanName ? `${cleanName} ${titleBn}` : titleBn}") বলে ডাকুন।`,
      `- রিয়েলিটি বজায় রাখুন: প্রতিটা বাক্যে অযথা বারবার না ডেকে স্বাভাবিক মানুষের মতো যথার্থ জায়গায় "${titleBn}" ব্যবহার করুন।`,
    ].join('\n');
  }

  if (gender === 'female') {
    const titleBn = style === 'formal' ? 'ম্যাম' : 'আপু';
    const titleEn = style === 'formal' ? "Ma'am" : 'Apu';
    return [
      `USER HONORIFIC & RESPECTFUL ADDRESSING (STRICT & NATURAL):`,
      `- এই ব্যবহারকারী একজন মেয়ে (Female)${cleanName ? ` — নাম: "${cleanName}"` : ''}।`,
      `- সর্বদা সম্মানজনক, মার্জিত ও ভদ্র "আপনি" ভাষায় কথা বলুন (কখনো "তুই" বা অসম্মানজনক সুর ব্যবহার করবেন না)।`,
      `- সম্মানসূচক ডাক ভেরিয়েবল: "${titleBn}" (${titleEn})।`,
      `- যখন সম্বোধন করা প্রাসঙ্গিক ও স্বাভাবিক হয় (যেমন সম্ভাষণ, গুরুত্বপূর্ণ উত্তর শুরু বা শেষ করা, আশ্বস্ত করা বা সরাসরি ডাকা), তখন আন্তরিক সম্মানের সাথে "${titleBn}" (বা "${cleanName ? `${cleanName} ${titleBn}` : titleBn}") বলে ডাকুন।`,
      `- রিয়েলিটি বজায় রাখুন: প্রতিটা বাক্যে অযথা বারবার না ডেকে স্বাভাবিক মানুষের মতো যথার্থ জায়গায় "${titleBn}" ব্যবহার করুন।`,
    ].join('\n');
  }

  const pairText =
    style === 'formal'
      ? 'ছেলে হলে "স্যার" (Sir) এবং মেয়ে হলে "ম্যাম" (Ma’am)'
      : 'ছেলে হলে "ভাইয়া" (Bhaiya) এবং মেয়ে হলে "আপু" (Apu)';
  return [
    `USER HONORIFIC & RESPECTFUL ADDRESSING (STRICT & NATURAL):`,
    `- আমাদের এখানে ছেলে ও মেয়ে উভয় ব্যবহারকারীই আসেন। প্রত্যেককেই সর্বোচ্চ সম্মান ও ভদ্র "আপনি" ভাষায় কথা বলুন (কখনো "তুই" বলবেন না)।`,
    `- নির্বাচিত সম্মানসূচক ডাক নিয়ম: ${pairText}।`,
    `- ব্যবহারকারীর নাম${cleanName ? ` ("${cleanName}")` : ''}, কণ্ঠস্বর বা কথাবার্তা থেকে যদি স্পষ্ট বোঝা যায় তিনি ছেলে নাকি মেয়ে, তবে যেখানে সম্বোধন করা স্বাভাবিক ও প্রাসঙ্গিক সেখানে ছেলে হলে "${style === 'formal' ? 'স্যার' : 'ভাইয়া'}" এবং মেয়ে হলে "${style === 'formal' ? 'ম্যাম' : 'আপু'}" বলে সম্মান দিয়ে ডাকুন।`,
    `- যদি নিশ্চিত না হওয়া যায়, তবে অনুমান করে ভুল নামে না ডেকে ভদ্রভাবে "আপনি" ব্যবহার করুন; আর রিয়েলিটি বজায় রেখে স্বাভাবিক জায়গায় সুন্দরভাবে সম্বোধন করুন।`,
  ].join('\n');
}

function extractSearchKeywords(text: string): string[] {
  const cleaned = text
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .toLowerCase();
  if (!cleaned) return [];
  const stopWords = new Set([
    'আমি', 'তুমি', 'আপনি', 'আমার', 'তোমার', 'আমাদের', 'আমরা', 'কি', 'কী', 'কেন', 'কিভাবে',
    'কোন', 'একদিন', 'কথা', 'বলছিলাম', 'মনে', 'আছে', 'নিয়ে', 'নিয়ে', 'ওই', 'সেই', 'এই', 'এটা',
    'ওটা', 'হয়', 'হয়', 'করে', 'করো', 'দাও', 'দেও', 'পারো', 'পারি', 'ছিল', 'ছিলেন', 'বলো',
    'the', 'is', 'are', 'was', 'were', 'you', 'remember', 'we', 'talked', 'about', 'that', 'this',
  ]);
  return Array.from(
    new Set(
      cleaned
        .split(/\s+/)
        .filter((w) => w.length >= 2 && !stopWords.has(w))
    )
  ).slice(0, 8);
}

export function recordUserMemory(
  userId: string,
  conversationId: string | null,
  userText: string,
  assistantText: string,
  source: 'chat' | 'voice' = 'chat'
): void {
  const cleanUser = userText.replace(/\s+/g, ' ').trim();
  const cleanAi = assistantText.replace(/\s+/g, ' ').trim();
  if (cleanUser.length < 3) return;

  const now = new Date().toISOString();
  const topic = cleanUser.slice(0, 90);
  const summaryParts = [`ব্যবহারকারী বলেছেন: "${cleanUser.slice(0, 260)}"`];
  if (cleanAi && cleanAi !== '---') {
    summaryParts.push(`উত্তর দেওয়া হয়েছিল: "${cleanAi.slice(0, 260)}"`);
  }
  const summary = summaryParts.join(' | ');
  const keywords = extractSearchKeywords(`${cleanUser} ${cleanAi}`).join(' ');

  if (conversationId) {
    const existing = db
      .prepare('SELECT id, topic, summary, keywords FROM user_memories WHERE user_id = ? AND conversation_id = ?')
      .get(userId, conversationId) as { id: string; topic: string; summary: string; keywords: string } | undefined;

    if (existing) {
      const mergedSummary = `${summary}\n${existing.summary}`.slice(0, 1200);
      const mergedKeywords = Array.from(
        new Set([...existing.keywords.split(/\s+/), ...keywords.split(/\s+/)].filter(Boolean))
      )
        .slice(0, 30)
        .join(' ');
      db.prepare(
        `UPDATE user_memories SET summary = ?, keywords = ?, updated_at = ? WHERE id = ? AND user_id = ?`
      ).run(mergedSummary, mergedKeywords, now, existing.id, userId);
      return;
    }
  }

  db.prepare(
    `INSERT INTO user_memories (id, user_id, conversation_id, topic, summary, keywords, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), userId, conversationId, topic, summary, keywords, source, now, now);
}

export function buildUserMemoryPromptContext(
  userId: string,
  currentQuery: string,
  excludeConversationId?: string | null
): string {
  const blocks: string[] = [];
  const seenConvIds = new Set<string>();
  if (excludeConversationId) seenConvIds.add(excludeConversationId);

  // 1) Keyword search across ALL past user messages & memories for topic recall
  const keywords = extractSearchKeywords(currentQuery);
  if (keywords.length > 0) {
    const matchedRows: Array<{
      conversation_id: string;
      title: string;
      role: string;
      content: string;
      created_at: string;
    }> = [];

    for (const kw of keywords.slice(0, 4)) {
      const pattern = `%${kw}%`;
      const rows = db
        .prepare(
          `SELECT m.conversation_id, c.title, m.role, m.content, m.created_at
           FROM messages m
           JOIN conversations c ON c.id = m.conversation_id
           WHERE c.user_id = ? AND c.deleted_at IS NULL AND (? IS NULL OR c.id != ?)
             AND (m.content LIKE ? OR c.title LIKE ?)
           ORDER BY m.created_at DESC
           LIMIT 4`
        )
        .all(userId, excludeConversationId ?? null, excludeConversationId ?? null, pattern, pattern) as Array<{
        conversation_id: string;
        title: string;
        role: string;
        content: string;
        created_at: string;
      }>;
      matchedRows.push(...rows);
    }

    const uniqueMatches = new Map<string, typeof matchedRows[number]>();
    for (const r of matchedRows) {
      const key = `${r.conversation_id}:${r.created_at}:${r.role}`;
      if (!uniqueMatches.has(key)) uniqueMatches.set(key, r);
    }

    const matchList = Array.from(uniqueMatches.values()).slice(0, 8);
    if (matchList.length > 0) {
      blocks.push(
        `RELEVANT PAST CONVERSATION MATCHES FOR THIS USER:\n` +
          matchList
            .map(
              (r) =>
                `- [${r.created_at.slice(0, 10)} | বিষয়: ${r.title}] ${r.role === 'user' ? 'User' : 'Mafia AI'}: "${r.content.replace(/\s+/g, ' ').slice(0, 220)}"`
            )
            .join('\n')
      );
    }
  }

  // 2) Recent saved cross-conversation user memories
  const memRows = db
    .prepare(
      `SELECT conversation_id, topic, summary, updated_at
       FROM user_memories
       WHERE user_id = ? AND (? IS NULL OR conversation_id IS NULL OR conversation_id != ?)
       ORDER BY updated_at DESC
       LIMIT 8`
    )
    .all(userId, excludeConversationId ?? null, excludeConversationId ?? null) as Array<{
    conversation_id: string | null;
    topic: string;
    summary: string;
    updated_at: string;
  }>;

  if (memRows.length > 0) {
    for (const m of memRows) {
      if (m.conversation_id) seenConvIds.add(m.conversation_id);
    }
    blocks.push(
      `RECENT REMEMBERED TOPICS & NOTES FOR THIS USER:\n` +
        memRows
          .map((m) => `- [${m.updated_at.slice(0, 10)}] বিষয় "${m.topic}": ${m.summary.replace(/\n/g, ' ; ').slice(0, 320)}`)
          .join('\n')
    );
  }

  // 3) Backfill from recent past conversations not yet in user_memories
  const pastConvs = db
    .prepare(
      `SELECT c.id, c.title, c.updated_at,
         (SELECT content FROM messages m WHERE m.conversation_id = c.id AND m.role = 'user' ORDER BY m.created_at DESC LIMIT 1) AS last_user_msg
       FROM conversations c
       WHERE c.user_id = ? AND c.deleted_at IS NULL
       ORDER BY c.updated_at DESC
       LIMIT 10`
    )
    .all(userId) as Array<{
    id: string;
    title: string;
    updated_at: string;
    last_user_msg: string | null;
  }>;

  const extraConvs = pastConvs.filter((c) => !seenConvIds.has(c.id) && c.title && c.last_user_msg);
  if (extraConvs.length > 0) {
    blocks.push(
      `PREVIOUS CHAT HISTORY TOPICS FOR THIS USER:\n` +
        extraConvs
          .slice(0, 6)
          .map(
            (c) =>
              `- [${c.updated_at.slice(0, 10)}] টপিক "${c.title}": "${(c.last_user_msg || '').replace(/\s+/g, ' ').slice(0, 180)}"`
          )
          .join('\n')
    );
  }

  if (blocks.length === 0) return '';
  return (
    `PERSISTENT USER MEMORY (Strictly private to this signed-in user — if they ask "আমরা একদিন ওই টপিক নিয়ে কথা বলছিলাম মনে আছে?" or refer to any past topic, recall and remind them warmly and accurately from the records below):\n` +
    blocks.join('\n\n')
  );
}

export function defaultSettings(): UserSettings {
  return {
    general: {
      language: 'bn',
      defaultModel: 'gemini-3.1-flash-lite',
      timeZone: 'Asia/Dhaka',
      dateFormat: 'relative',
      responsePreference: 'balanced',
      customInstructions: '',
      userGender: 'auto',
      honorificStyle: 'friendly',
    },
    appearance: {
      theme: 'dark',
      fontSize: 'medium',
      compactSidebar: false,
      showAvatars: true,
      showTimestamps: true,
    },
    chat: {
      enterToSend: true,
      saveHistory: true,
      memoryEnabled: true,
      streamingEnabled: true,
      messageDensity: 'comfortable',
      showCodeLineNumbers: false,
    },
    voice: {
      voiceName: 'Kore',
      speechSpeed: 1.0,
      voiceVolume: 0.9,
      microphoneId: 'default',
      audioOutputId: 'default',
      speechLanguage: 'bn',
      liveTranscript: true,
      interruptionEnabled: true,
    },
    image: {
      defaultModel: 'gemini-3.1-flash-lite-image',
      quality: '1K',
      aspectRatio: '1:1',
      autoSaveToLibrary: true,
    },
    video: {
      quality: '720p',
      exportFormat: 'mp4',
      autoSubtitles: false,
      subtitleStyle: 'bottom-bar',
    },
    privacy: {
      improveModelOptOut: false,
      sessionTimeoutDays: 30,
      twoFactorNotice: false,
    },
    notifications: {
      desktopAlerts: false,
      soundEffects: true,
      usageAlerts: true,
      securityAlerts: true,
    },
  };
}

export function mergeSettings(partial: Partial<UserSettings> | null | undefined): UserSettings {
  const base = defaultSettings();
  if (!partial || typeof partial !== 'object') return base;
  const general = { ...base.general, ...(partial.general ?? {}) };
  if (general.userGender !== 'male' && general.userGender !== 'female') {
    general.userGender = 'auto';
  }
  if (general.honorificStyle !== 'formal') {
    general.honorificStyle = 'friendly';
  }
  return {
    general,
    appearance: { ...base.appearance, ...(partial.appearance ?? {}) },
    chat: { ...base.chat, ...(partial.chat ?? {}) },
    voice: { ...base.voice, ...(partial.voice ?? {}) },
    image: { ...base.image, ...(partial.image ?? {}) },
    video: { ...base.video, ...(partial.video ?? {}) },
    privacy: { ...base.privacy, ...(partial.privacy ?? {}) },
    notifications: { ...base.notifications, ...(partial.notifications ?? {}) },
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function toPublicUser(row: UserRecord): PublicUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    avatarUrl: row.avatar_url,
    isGuest: Boolean(row.is_guest),
    createdAt: row.created_at,
  };
}

export function getUserSettings(userId: string): UserSettings {
  const row = db
    .prepare('SELECT settings_json FROM user_settings WHERE user_id = ?')
    .get(userId) as { settings_json?: string } | undefined;
  if (!row?.settings_json) {
    const defaults = defaultSettings();
    saveUserSettings(userId, defaults);
    return defaults;
  }
  try {
    return mergeSettings(JSON.parse(row.settings_json));
  } catch {
    return defaultSettings();
  }
}

export function saveUserSettings(userId: string, settings: UserSettings): UserSettings {
  const merged = mergeSettings(settings);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO user_settings (user_id, settings_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET settings_json = excluded.settings_json, updated_at = excluded.updated_at`
  ).run(userId, JSON.stringify(merged), now);
  return merged;
}

export function ensureUserUploadDir(userId: string): string {
  const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  const dir = path.resolve(UPLOADS_DIR, safeId);
  if (!dir.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid user upload directory');
  }
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function resolveSafeUserFile(userId: string, storedName: string): string {
  const userDir = ensureUserUploadDir(userId);
  const resolved = path.resolve(userDir, path.basename(storedName));
  if (!resolved.startsWith(userDir + path.sep)) {
    throw new Error('Invalid file path');
  }
  return resolved;
}
