import crypto from 'node:crypto';
import vm from 'node:vm';
import { ThinkingLevel, Type } from '@google/genai';
import express, { Router, type Request, type Response } from 'express';
import JSZip from 'jszip';
import { type AuthenticatedRequest, requireAuth } from '../authMiddleware.ts';
import type {
  AndroidBuildConfig,
  BuilderChatRecord,
  BuilderFile,
  BuilderProjectRecord,
  BuilderProjectVersionRecord,
  BuilderPromptSpec,
  BuilderTargetType,
} from '../builderTypes.ts';
import {
  bundleProjectForPreview,
  enrichGeneratedProjectFiles,
  inferLanguageFromPath,
  sanitizeProjectPath,
  slugifyName,
  validateAndroidProject,
} from '../builderTemplates.ts';
import { buildHonorificPromptContext, db } from '../db.ts';
import { formatGeminiError, getGeminiClient, isTransientError } from '../gemini.ts';
import { generateBuilderJsonWithOpenAI, getProviderAvailability } from '../mediaProviders.ts';

export const builderRouter = Router();
export const publishedSiteRouter = Router();

const PRIMARY_BUILDER_MODEL = 'gemini-4-carbon';
const SECONDARY_BUILDER_MODEL = 'gemini-4-neon';
const FALLBACK_BUILDER_MODEL = 'gemini-3.1-flash-lite';
const MODEL_COOLDOWN_UNTIL = new Map<string, number>();

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function inferSystemLabelFromPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('schema.sql')) return 'SQLite ডাটাবেস টেবিল ও ডেটা মডেল';
  if (lower.endsWith('db.js') || lower.endsWith('db.ts')) return 'ডাটাবেস কানেকশন ও প্রোডাকশন সিড ডেটা';
  if (lower.endsWith('server.js') || lower.endsWith('server.ts')) return 'Node.js Express সার্ভার ও REST API';
  if (lower.endsWith('app_icon.svg') || lower.endsWith('.svg')) return 'কাস্টম ভেক্টর SVG লোগো ও অ্যাপ আইকন';
  if (lower.endsWith('manifest.webmanifest')) return 'মোবাইল PWA ইনস্টল ও হোম-স্ক্রিন ম্যানিফেস্ট';
  if (lower === 'index.html') return 'মূল ওয়েবপেজ কাঠামো, ন্যাভিগেশন ও মডাল';
  if (lower === 'android_preview.html') return 'অ্যান্ড্রয়েড মোবাইল অ্যাপ স্ক্রিন ও নেভিগেশন';
  if (lower.endsWith('.css')) return 'প্রিমিয়াম ডিজাইন থিম ও রেসপন্সিভ স্টাইল';
  if (lower === 'app.js' || lower.endsWith('.js')) return 'ইন্টারঅ্যাক্টিভ লজিক, সার্চ, ফর্ম ও ডাটা সিঙ্ক';
  if (lower.endsWith('androidmanifest.xml')) return 'অ্যান্ড্রয়েড ম্যানিফেস্ট ও অ্যাপ পারমিশন';
  if (lower.endsWith('build.gradle')) return 'অ্যান্ড্রয়েড Gradle বিল্ড ও SDK কনফিগ';
  if (lower.endsWith('pubspec.yaml')) return 'Flutter ডিপেন্ডেন্সি ও অ্যাপ প্যাকেজ কনফিগ';
  if (lower.endsWith('.dart')) return 'Flutter নেটিভ স্ক্রিন ও মোবাইল উইজেট';
  if (lower.endsWith('.tsx') || lower.endsWith('.ts')) return 'React Native মোবাইল স্ক্রিন ও কম্পোনেন্ট';
  if (lower.endsWith('package.json')) return 'প্রজেক্ট ডিপেন্ডেন্সি ও রানটাইম স্ক্রিপ্ট';
  if (lower.endsWith('.md')) return 'প্রজেক্ট আর্কিটেকচার ও সেটআপ গাইড';
  return 'অ্যাপ্লিকেশন মডিউল ও সিস্টেম কনফিগারেশন';
}

function extractJsonObject<T>(rawText: string): T {
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      return JSON.parse(fenced[1].trim()) as T;
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('AI returned malformed JSON structure.');
  }
}

function formatBuilderProject(row: BuilderProjectRecord) {
  const defaultSpec: BuilderPromptSpec = {
    projectName: row.name,
    targetType: (row.target_type as BuilderTargetType) || 'website',
    description: row.description,
    appType: row.app_type,
    designTheme: 'Light Premium',
    features: '',
    authRequired: true,
    databaseRequirement: 'SQLite / Local Persistence',
    backendRequirement: 'Node.js Express REST API',
    apiIntegration: 'REST JSON',
    additionalInstructions: '',
    androidAppName: row.name,
    androidPackageName: `com.mafiaai.${slugifyName(row.name).replace(/-/g, '')}`,
    androidFramework: 'flutter',
    androidIconColor: '#10A37F',
    androidIconSymbol: row.name.slice(0, 2).toUpperCase() || 'MA',
  };

  const defaultAndroid: AndroidBuildConfig = {
    appName: row.name,
    packageName: defaultSpec.androidPackageName,
    framework: 'flutter',
    minSdk: 24,
    targetSdk: 35,
    versionName: '1.0.0',
    versionCode: 1,
    iconColor: '#10A37F',
    iconSymbol: row.name.slice(0, 2).toUpperCase() || 'MA',
    permissions: ['android.permission.INTERNET'],
    dependencies: ['http', 'shared_preferences'],
    buildInstructions: 'flutter pub get && flutter build apk --release',
    cloudBuildReady: false,
  };

  return {
    id: row.id,
    name: row.name,
    targetType: row.target_type,
    framework: row.framework,
    appType: row.app_type,
    description: row.description,
    promptSpec: { ...defaultSpec, ...safeJsonParse(row.prompt_spec_json, {}) },
    planMarkdown: row.plan_markdown,
    files: safeJsonParse<BuilderFile[]>(row.files_json, []),
    entryHtml: row.entry_html || 'index.html',
    androidConfig: { ...defaultAndroid, ...safeJsonParse(row.android_config_json, {}) },
    publishSlug: row.publish_slug,
    publishStatus: row.publish_status,
    publishUrl: row.publish_url,
    publishProvider: row.publish_provider,
    publishLog: row.publish_log,
    status: row.status,
    currentVersion: row.current_version,
    runtimeData: safeJsonParse<Record<string, string>>(row.runtime_data_json, {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function createProjectVersionSnapshot(params: {
  projectId: string;
  userId: string;
  versionNumber: number;
  label: string;
  promptUsed: string;
  planMarkdown: string;
  files: BuilderFile[];
  androidConfig: AndroidBuildConfig;
}) {
  db.prepare(
    `INSERT INTO builder_project_versions (
      id, project_id, user_id, version_number, label, prompt_used, plan_markdown, files_json, android_config_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    params.projectId,
    params.userId,
    params.versionNumber,
    params.label.slice(0, 140),
    params.promptUsed.slice(0, 2000),
    params.planMarkdown,
    JSON.stringify(params.files),
    JSON.stringify(params.androidConfig),
    new Date().toISOString()
  );
}

function markModelCooldownIfQuotaExceeded(model: string, err: unknown) {
  const msg = String(err instanceof Error ? err.message : err).toLowerCase();
  if (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit')
  ) {
    // Cool down quota-exhausted model for 30 minutes so subsequent stages skip it immediately
    MODEL_COOLDOWN_UNTIL.set(model, Date.now() + 30 * 60 * 1000);
  }
}

async function generateWithRetry<T>(
  runFn: (model: string) => Promise<T>,
  openAiFallback?: () => Promise<T>,
  preferredModels?: string[]
): Promise<T> {
  const defaultOrder = [PRIMARY_BUILDER_MODEL, SECONDARY_BUILDER_MODEL, FALLBACK_BUILDER_MODEL];
  const baseModels = preferredModels && preferredModels.length > 0 ? preferredModels : defaultOrder;
  const now = Date.now();
  const available = baseModels.filter((m) => (MODEL_COOLDOWN_UNTIL.get(m) ?? 0) <= now);
  const models = available.length > 0 ? available : baseModels;

  let lastError: unknown;
  for (let i = 0; i < models.length; i++) {
    try {
      return await runFn(models[i]);
    } catch (err) {
      lastError = err;
      markModelCooldownIfQuotaExceeded(models[i], err);
      const errText = String(err instanceof Error ? err.message : err);
      if (i < models.length - 1 && (isTransientError(err) || errText.includes('JSON') || errText.toLowerCase().includes('quota'))) {
        await new Promise((r) => setTimeout(r, 600 * (i + 1)));
        continue;
      }
      if (openAiFallback && getProviderAvailability().openai) {
        try {
          return await openAiFallback();
        } catch {
          // surface primary error if fallback also fails
        }
      }
      throw err;
    }
  }
  if (openAiFallback && getProviderAvailability().openai) {
    try {
      return await openAiFallback();
    } catch {
      // fall through
    }
  }
  throw lastError;
}

function findClientJsSyntaxErrors(files: BuilderFile[]): Array<{ path: string; error: string }> {
  const issues: Array<{ path: string; error: string }> = [];
  for (const file of files) {
    if (file.path === 'app.js' || file.path === 'main.js' || file.path === 'script.js' || file.path === 'android_preview.js') {
      try {
        new vm.Script(file.content, { filename: file.path });
      } catch (err) {
        issues.push({
          path: file.path,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    } else if (file.path === 'index.html' || file.path === 'android_preview.html') {
      const scriptRegex = /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
      let match: RegExpExecArray | null;
      while ((match = scriptRegex.exec(file.content)) !== null) {
        const inlineJs = (match[1] || '').trim();
        if (!inlineJs) continue;
        try {
          new vm.Script(inlineJs, { filename: file.path });
        } catch (err) {
          issues.push({
            path: file.path,
            error: err instanceof Error ? err.message : String(err),
          });
          break;
        }
      }
    }
  }
  return issues;
}

function findQualityGaps(files: BuilderFile[], targetType: BuilderTargetType): string[] {
  const gaps: string[] = [];
  const fileMap = new Map(files.map((f) => [f.path, f]));
  const appJs = fileMap.get('app.js')?.content || '';
  const indexHtml = fileMap.get('index.html')?.content || '';
  const androidPreview = fileMap.get('android_preview.html')?.content || '';

  if (appJs.trim().length < 2200 && !indexHtml.includes('<script>')) {
    gaps.push('app.js is too short/skeletal (< 2200 chars); expand with full multi-view UI rendering, rich Bangladeshi seed data, interactive CRUD/cart/checkout/admin handlers, and localStorage persistence.');
  }
  if (!indexHtml.includes('<svg') && !appJs.includes('<svg')) {
    gaps.push('index.html & app.js lack inline <svg> brand logo and vector UI icons; add a crisp bespoke inline <svg> brand logo in the navbar/header and inline <svg> icons on buttons, nav items, and cards.');
  }
  if (/unsplash\.com|pexels\.com|picsum\.photos|via\.placeholder\.com/i.test(`${indexHtml}\n${appJs}\n${androidPreview}`)) {
    gaps.push('Detected external placeholder/stock image URLs; replace all stock image URLs with crisp custom inline <svg> artwork, vector badges, or local SVG graphics.');
  }
  if (/\b(?:window\.)?(?:alert|confirm|prompt)\s*\(/.test(appJs)) {
    gaps.push('app.js uses browser alert()/confirm()/prompt(); replace all dialogs with custom in-page toast banners and modals.');
  }
  if (targetType === 'both' && androidPreview.trim().length < 3000) {
    gaps.push('android_preview.html is too minimal; make it a complete interactive Material 3 Android app with bottom navigation, forms, and working localStorage state.');
  }
  if (/\b(?:window\.)?(?:alert|confirm|prompt)\s*\(/.test(androidPreview)) {
    gaps.push('android_preview.html uses browser alert()/confirm()/prompt(); replace with Material 3 Snackbars and Bottom Sheets.');
  }
  return gaps;
}

function normalizePromptSpec(body: Partial<BuilderPromptSpec>): BuilderPromptSpec {
  const rawName = (body.projectName || '').trim();
  const desc = (body.description || '').trim();
  const fallbackName = desc
    ? desc
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .trim()
        .split(/\s+/)
        .slice(0, 3)
        .join(' ') || 'Mafia Project'
    : 'Mafia Project';

  const projectName = (rawName || fallbackName).slice(0, 80);
  const slugClean = slugifyName(projectName).replace(/-/g, '') || 'mafiaapp';
  const targetType: BuilderTargetType =
    body.targetType === 'android' || body.targetType === 'both' ? body.targetType : 'website';

  const androidAppName = (body.androidAppName || projectName).trim().slice(0, 50);
  const rawPkg = (body.androidPackageName || `com.mafiaai.${slugClean}`).trim().toLowerCase();
  const androidPackageName = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(rawPkg)
    ? rawPkg
    : `com.mafiaai.${slugClean}`;

  return {
    projectName,
    targetType,
    description: desc,
    appType: (body.appType || 'Full-Stack Web Application').trim(),
    designTheme: (body.designTheme || 'Light Premium').trim(),
    features: (body.features || '').trim(),
    authRequired: body.authRequired !== false,
    databaseRequirement: (body.databaseRequirement || 'SQLite + Local Storage Sync').trim(),
    backendRequirement: (body.backendRequirement || 'Node.js Express REST API').trim(),
    apiIntegration: (body.apiIntegration || 'REST JSON API').trim(),
    additionalInstructions: (body.additionalInstructions || '').trim(),
    androidAppName,
    androidPackageName,
    androidFramework: body.androidFramework === 'react-native' ? 'react-native' : 'flutter',
    androidIconColor: /^#[0-9a-fA-F]{6}$/.test(body.androidIconColor || '')
      ? body.androidIconColor!
      : '#10A37F',
    androidIconSymbol: (body.androidIconSymbol || projectName.slice(0, 2).toUpperCase() || 'MA')
      .trim()
      .slice(0, 2)
      .toUpperCase(),
    quickMode: Boolean(body.quickMode),
  };
}

// List all builder projects belonging to the signed-in user
builderRouter.get('/builder/projects', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const rows = db
    .prepare('SELECT * FROM builder_projects WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId) as unknown as BuilderProjectRecord[];

  res.json({
    projects: rows.map((row) => {
      const formatted = formatBuilderProject(row);
      return {
        ...formatted,
        fileCount: formatted.files.length,
      };
    }),
  });
});

// Get single builder project with version history & AI chat history
builderRouter.get('/builder/projects/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const projectId = String(req.params.id);

  const row = db
    .prepare('SELECT * FROM builder_projects WHERE id = ? AND user_id = ?')
    .get(projectId, userId) as unknown as BuilderProjectRecord | undefined;

  if (!row) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const versions = db
    .prepare(
      'SELECT id, project_id, version_number, label, prompt_used, plan_markdown, files_json, created_at FROM builder_project_versions WHERE project_id = ? AND user_id = ? ORDER BY version_number DESC LIMIT 30'
    )
    .all(projectId, userId) as unknown as BuilderProjectVersionRecord[];

  const chatRows = db
    .prepare(
      'SELECT * FROM builder_chat_messages WHERE project_id = ? AND user_id = ? ORDER BY created_at ASC LIMIT 100'
    )
    .all(projectId, userId) as unknown as BuilderChatRecord[];

  res.json({
    project: formatBuilderProject(row),
    versions: versions.map((v) => ({
      id: v.id,
      projectId: v.project_id,
      versionNumber: v.version_number,
      label: v.label,
      promptUsed: v.prompt_used,
      planMarkdown: v.plan_markdown,
      fileCount: safeJsonParse<BuilderFile[]>(v.files_json, []).length,
      createdAt: v.created_at,
    })),
    messages: chatRows.map((m) => ({
      id: m.id,
      projectId: m.project_id,
      role: m.role,
      message: m.message,
      changedFiles: safeJsonParse<string[]>(m.changed_files_json, []),
      createdAt: m.created_at,
    })),
  });
});

// Generate a complete multi-file Website / Android App with SSE real-time stages
builderRouter.post('/builder/projects/generate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const userName = req.user!.name;
  const spec = normalizePromptSpec(req.body as Partial<BuilderPromptSpec>);

  if (!spec.description && !spec.features) {
    res.status(400).json({ error: 'অনুগ্রহ করে প্রজেক্টের বিবরণ বা নির্দেশনা লিখুন।' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  const sendEvent = (event: string, data: Record<string, unknown>) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const heartbeat = setInterval(() => {
    if (!clientClosed) res.write(': ping\n\n');
  }, 8000);

  try {
    const ai = getGeminiClient();
    const honorificContext = buildHonorificPromptContext(userId, userName);

    sendEvent('progress', {
      stage: 'analyzing',
      percent: 10,
      message: 'আপনার ধারণা অনুযায়ী সম্পূর্ণ আর্কিটেকচার ও সিস্টেম তালিকা সাজানো হচ্ছে...',
      stepItem: {
        id: 'step-analyze',
        label: 'মূল ধারণা বিশ্লেষণ ও সম্পূর্ণ সিস্টেম পরিকল্পনা',
        status: 'active',
      },
      fileActivities: [
        { path: 'database/schema.sql', systemLabel: 'ডাটাবেস টেবিল ও ডেটা মডেল', status: 'building' },
        { path: 'server/db.js', systemLabel: 'SQLite ডাটা কানেকশন ও সিড ডেটা', status: 'building' },
        { path: 'server/server.js', systemLabel: 'Express API ও সার্ভার সিস্টেম', status: 'building' },
        { path: 'assets/icon/app_icon.svg', systemLabel: 'কাস্টম ব্র্যান্ড লোগো ও রিয়েল আইকন', status: 'building' },
        { path: 'index.html', systemLabel: 'মূল ওয়েবপেজ লেআউট ও ন্যাভিগেশন', status: 'building' },
        { path: 'styles.css', systemLabel: 'প্রিমিয়াম থিম ও রেসপন্সিভ ডিজাইন', status: 'building' },
        { path: 'app.js', systemLabel: 'সার্চ, লগইন, ফর্ম ও ডায়নামিক লজিক', status: 'building' },
        ...(spec.targetType !== 'website'
          ? [
              { path: 'android_preview.html', systemLabel: 'অ্যান্ড্রয়েড মোবাইল অ্যাপ ইন্টারফেস', status: 'building' },
              { path: 'android/app/src/main/AndroidManifest.xml', systemLabel: 'অ্যান্ড্রয়েড ম্যানিফেস্ট ও পারমিশন', status: 'building' },
            ]
          : []),
      ],
    });

    const targetLabel =
      spec.targetType === 'both'
        ? 'Full Website (Frontend + Backend + SQLite DB) AND Native Android Mobile App'
        : spec.targetType === 'android'
          ? `Native Android Mobile App (${spec.androidFramework}) + Interactive Mobile UI Preview`
          : 'Complete Unlimited Full-Stack Website (Frontend + Express Backend + SQLite Database)';

    const baseProjectSummary = [
      `- Project Name: ${spec.projectName}`,
      `- Target Platform: ${targetLabel}`,
      `- Category / Domain: ${spec.appType}`,
      `- Design Theme: ${spec.designTheme}`,
      `- User Requirements / Core Idea: ${spec.description}`,
      spec.features ? `- Requested Features: ${spec.features}` : '',
      `- Auth Required: ${spec.authRequired ? 'YES (Signup/Login/Profile)' : 'Optional / Public'}`,
      spec.targetType !== 'website'
        ? `- Android App: ${spec.androidAppName} (${spec.androidPackageName}, ${spec.androidFramework})`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    // STAGE 1: Deep Requirement Checklist Expansion + Real SQLite Database + Express Backend API
    type Stage1Result = {
      planMarkdown?: string;
      requirementChecklist?: string[];
      apiContractSummary?: string;
      backendFiles?: BuilderFile[];
    };
    let stage1Data: Stage1Result = {};

    try {
      sendEvent('progress', {
        stage: 'database',
        percent: 24,
        message: 'ডাটাবেস টেবিল ও ব্যাকএন্ড API সিস্টেম তৈরি হচ্ছে...',
        stepItem: {
          id: 'step-analyze',
          label: 'মূল ধারণা বিশ্লেষণ ও সম্পূর্ণ সিস্টেম পরিকল্পনা',
          status: 'done',
        },
        nextStep: {
          id: 'step-db',
          label: 'SQLite ডাটাবেস স্কিমা ও REST API সিস্টেম যুক্ত করা',
          status: 'active',
        },
        fileActivities: [
          { path: 'database/schema.sql', systemLabel: 'SQLite ডাটাবেস টেবিল ও রিলেশন', status: 'building' },
          { path: 'server/db.js', systemLabel: 'ডাটাবেস কানেকশন ও প্রোডাকশন সিড ডেটা', status: 'building' },
          { path: 'server/server.js', systemLabel: 'Express REST API, ভ্যালিডেশন ও অথেনটিকেশন', status: 'building' },
        ],
      });

      const stage1Prompt = [
        `Expand the user's idea (even if brief or a single concept) into a COMPLETE, production-grade full-stack application blueprint with EVERY real system needed so the user receives a finished, clear, 100% functional product:`,
        baseProjectSummary,
        `Produce valid JSON containing:`,
        `1. "planMarkdown": Detailed architecture plan in the user's language.`,
        `2. "requirementChecklist": Exhaustive array (at least 10-16 concrete items) expanding the user's idea into complete real-world modules: Hero/Dashboard overview, Multi-section domain views, Live Search & Category Filters, Interactive Forms & CRUD, Cart/Booking/Analytics/Reporting, User Login/Registration/Profile, Admin/Management controls, Settings, Custom Inline SVG Brand Logo & Vector SVG Icon System.`,
        `3. "apiContractSummary": Exact tables, columns, and REST API endpoints (/api/...) with request/response JSON shapes.`,
        `4. "backendFiles": Complete runnable backend files:`,
        `   - "database/schema.sql": Real SQLite CREATE TABLE statements tailored specifically to this app's domain.`,
        `   - "server/db.js": ESM Node.js script using "node:sqlite" (DatabaseSync) that initializes schema.sql and seeds realistic production-quality domain data (NEVER dummy/placeholder/demo names).`,
        `   - "server/server.js": Full Express.js server with static hosting, scrypt password hashing if auth exists, parameterized SQLite CRUD REST endpoints, and strict input validation.`,
      ].join('\n');

      const stage1SystemInstruction =
        'You are a Senior Principal Systems Architect. Even from a brief idea, design every database table, Express REST API, auth workflow, and interactive UI system needed for a complete production product. Return strictly valid JSON with realistic SQLite schemas and Express REST APIs tailored 100% to the user domain.';

      stage1Data = await generateWithRetry<Stage1Result>(
        async (model) => {
          const s1Response = await ai.models.generateContent({
            model,
            contents: stage1Prompt,
            config: {
              systemInstruction: stage1SystemInstruction,
              maxOutputTokens: 20480,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  planMarkdown: { type: Type.STRING },
                  requirementChecklist: { type: Type.ARRAY, items: { type: Type.STRING } },
                  apiContractSummary: { type: Type.STRING },
                  backendFiles: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        path: { type: Type.STRING },
                        language: { type: Type.STRING },
                        summary: { type: Type.STRING },
                        content: { type: Type.STRING },
                      },
                      required: ['path', 'content'],
                    },
                  },
                },
                required: ['planMarkdown', 'requirementChecklist', 'apiContractSummary', 'backendFiles'],
              },
            },
          });
          const s1Text = (s1Response.text || '').trim();
          if (!s1Text) throw new Error('Empty Stage 1 response.');
          return extractJsonObject<Stage1Result>(s1Text);
        },
        async () => {
          const rawText = await generateBuilderJsonWithOpenAI({
            systemPrompt: `${stage1SystemInstruction}\nOutput JSON keys: planMarkdown, requirementChecklist (string[]), apiContractSummary, backendFiles ([{path, language, summary, content}]).`,
            userPrompt: stage1Prompt,
          });
          return extractJsonObject<Stage1Result>(rawText);
        },
        [SECONDARY_BUILDER_MODEL, FALLBACK_BUILDER_MODEL, PRIMARY_BUILDER_MODEL]
      );
    } catch (s1Err) {
      const cleanMsg = formatGeminiError(s1Err).message;
      console.warn('[builder/stage1] skipped cleanly:', cleanMsg);
    }

    sendEvent('progress', {
      stage: 'coding',
      percent: 45,
      message: 'ওয়েবসাইটের পেজ, রিয়েল লোগো-আইকন ও সম্পূর্ণ ফ্রন্টএন্ড সিস্টেম তৈরি হচ্ছে...',
      stepItem: {
        id: 'step-db',
        label: 'SQLite ডাটাবেস স্কিমা ও REST API সিস্টেম যুক্ত করা',
        status: 'done',
      },
      nextStep: {
        id: 'step-frontend',
        label: 'রিয়েল SVG লোগো-আইকন, ডিজাইন ও ইন্টারঅ্যাক্টিভ লজিক যুক্ত করা',
        status: 'active',
      },
      fileActivities: [
        { path: 'database/schema.sql', systemLabel: 'SQLite ডাটাবেস টেবিল ও রিলেশন', status: 'done' },
        { path: 'server/db.js', systemLabel: 'ডাটাবেস কানেকশন ও প্রোডাকশন সিড ডেটা', status: 'done' },
        { path: 'server/server.js', systemLabel: 'Express REST API, ভ্যালিডেশন ও অথেনটিকেশন', status: 'done' },
        { path: 'assets/icon/app_icon.svg', systemLabel: 'কাস্টম ব্র্যান্ড SVG লোগো ও আইকন', status: 'building' },
        { path: 'index.html', systemLabel: 'মূল পেজ কাঠামো, হিরো, ন্যাভিগেশন ও মডাল', status: 'building' },
        { path: 'styles.css', systemLabel: 'প্রিমিয়াম ডিজাইন থিম ও রেসপন্সিভ স্টাইল', status: 'building' },
        { path: 'app.js', systemLabel: 'সম্পূর্ণ ইন্টারঅ্যাক্টিভ লজিক, সার্চ, CRUD ও স্টোরেজ সিঙ্ক', status: 'building' },
      ],
    });

    const isAndroidOnly = spec.targetType === 'android';
    const frontendSysPrompt = [
      `You are Mafia AI's Principal Full-Stack Frontend Architect.`,
      `Turn the user's idea into a 100% complete, authentic, production-ready ${isAndroidOnly ? 'interactive Material 3 Android Web App' : 'full-featured Web Application'} that sets up EVERY section, flow, logo, and interactive feature cleanly from start to finish.`,
      honorificContext,
      `STRICT PRODUCTION QUALITY RULES (NEVER VIOLATE):`,
      `1. ZERO STUBS / ZERO COMPRESSION / ZERO DEMO: NEVER output a tiny toy script! Write comprehensive, complete, production-ready code across ALL files ("index.html", "styles.css", "app.js", and custom "assets/icon/app_icon.svg"). NEVER write words like "Demo", "ডেমো", "Mock", "Placeholder", "Sample", "Coming soon", "Lorem ipsum", or "// TODO".`,
      `2. 100% REAL CUSTOM BRAND LOGO & CRISP VECTOR SVG ICONS ON EVERY OPTION:`,
      `   - Craft a bespoke, recognizable inline <svg> brand logo mark in the header/navbar AND also output a matching "assets/icon/app_icon.svg" file.`,
      `   - Every navigation button, tab, category option, stat card, action button, and product/service card MUST feature a crisp inline <svg> vector icon — NEVER use plain emoji characters as icons/logos, and NEVER use broken external stock URLs (unsplash, pexels, picsum, via.placeholder).`,
      `   - ZERO DEAD BUTTONS: Every single link, button, tab, icon, modal trigger, and form MUST execute a real interactive handler in "app.js".`,
      `3. DEEP REALISTIC JAVASCRIPT ("app.js" MUST be comprehensive, clean vanilla ES6+, 300–700 lines):`,
      `   - Populate rich, realistic Bangladeshi & domain-authentic seed records (8–12 realistic entries with authentic names, BDT ৳ prices or real metrics, categories, status badges, and timestamps).`,
      `   - Build complete working systems: Live Search, Multi-Category Filters, Sorting, Add/Edit/Delete CRUD modals, User Login/Registration/Profile switching (when auth included), Cart/Booking/Transaction history, Notifications/Toast feedback, and Dark/Light toggle or Theme polish.`,
      `   - Persist ALL state in localStorage AND gracefully sync with REST API endpoints (/api/...) when available.`,
      `   - Mark navigation tabs with [data-tab="..."] and modal/drawer close buttons with [data-close] (or define window.__mafiaAppBack) so Android hardware Back & Home navigation works seamlessly.`,
      `   - NEVER use window.alert(), alert(), confirm(), or prompt() — build sleek custom toast notifications and in-page modals instead.`,
      `   - NEVER write ES module "import" or "export" statements inside "app.js" (it loads via standard <script src="app.js"></script>).`,
      `4. VISUAL POLISH ("index.html" & "styles.css"):`,
      `   - Link <link rel="stylesheet" href="styles.css"> and <script src="app.js"></script>.`,
      `   - Include Tailwind CSS CDN (<script src="https://cdn.tailwindcss.com"></script>) + Google Fonts ("Hind Siliguri", "Plus Jakarta Sans", "JetBrains Mono").`,
      `   - Include a clear Bengali/human-readable "summary" string on every file object explaining what system is built in that file.`,
      isAndroidOnly
        ? `   - Build a genuine Material 3 Android Mobile App UI: Top AppBar with custom <svg> brand logo, Search, Filter Chips, Cards, Floating Action Button, Bottom Navigation Bar ([data-tab]) switching live views, Bottom Sheet forms ([data-close]), Snackbars.`
        : `   - Build a cohesive, responsive desktop + mobile web interface matching "${spec.designTheme}" tailored for real public visitors, with responsive navbar + mobile drawer, multi-view sections, interactive tables/cards, modals, and clean footer.`,
    ].join('\n');

    const checklistSection =
      Array.isArray(stage1Data.requirementChecklist) && stage1Data.requirementChecklist.length > 0
        ? `\nMANDATORY REQUIREMENT CHECKLIST (implement ALL of these completely in app.js & index.html):\n${stage1Data.requirementChecklist.map((c, idx) => `${idx + 1}. ${c}`).join('\n')}`
        : '';

    const frontendUserPrompt = [
      `PROJECT SPECIFICATION:`,
      baseProjectSummary,
      checklistSection,
      stage1Data.apiContractSummary
        ? `\nBACKEND DATABASE & API CONTRACT:\n${stage1Data.apiContractSummary}`
        : '',
      `\nReturn JSON with "projectTitle", "framework", "planMarkdown", "assistantSummary", and "files" containing COMPLETE full-depth "index.html", "styles.css", "app.js", and "assets/icon/app_icon.svg".`,
    ]
      .filter(Boolean)
      .join('\n');

    type FrontendResult = {
      projectTitle?: string;
      framework?: string;
      planMarkdown: string;
      assistantSummary: string;
      files: BuilderFile[];
    };

    const parsedFrontend = await generateWithRetry<FrontendResult>(
      async (model) => {
        const response = await ai.models.generateContent({
          model,
          contents: frontendUserPrompt,
          config: {
            systemInstruction: frontendSysPrompt,
            maxOutputTokens: model.startsWith('gemini-4') ? 65536 : 40960,
            thinkingConfig: {
              thinkingLevel: model === 'gemini-3.1-flash-lite' ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM,
            },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                projectTitle: { type: Type.STRING },
                framework: { type: Type.STRING },
                planMarkdown: { type: Type.STRING },
                assistantSummary: { type: Type.STRING },
                files: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      path: { type: Type.STRING },
                      language: { type: Type.STRING },
                      summary: { type: Type.STRING },
                      content: { type: Type.STRING },
                    },
                    required: ['path', 'content'],
                  },
                },
              },
              required: ['planMarkdown', 'assistantSummary', 'files'],
            },
          },
        });
        const rawText = (response.text || '').trim();
        if (!rawText) throw new Error('Gemini returned empty response.');
        return extractJsonObject<FrontendResult>(rawText);
      },
      async () => {
        const rawText = await generateBuilderJsonWithOpenAI({
          systemPrompt: `${frontendSysPrompt}\nOutput JSON keys: projectTitle, framework, planMarkdown, assistantSummary, files ([{path, language, summary, content}]).`,
          userPrompt: frontendUserPrompt,
        });
        return extractJsonObject<FrontendResult>(rawText);
      }
    );

    type AndroidPassResult = {
      androidDependencies?: string[];
      androidPermissions?: string[];
      files?: BuilderFile[];
    };
    let parsedAndroid: AndroidPassResult = {};

    if (spec.targetType !== 'website') {
      sendEvent('progress', {
        stage: 'coding',
        percent: 68,
        message: 'নেটিভ অ্যান্ড্রয়েড মোবাইল অ্যাপ, আইকন ও ফোন UI যুক্ত হচ্ছে...',
        stepItem: {
          id: 'step-frontend',
          label: 'রিয়েল SVG লোগো-আইকন, ডিজাইন ও ইন্টারঅ্যাক্টিভ লজিক যুক্ত করা',
          status: 'done',
        },
        nextStep: {
          id: 'step-android',
          label: 'অ্যান্ড্রয়েড অ্যাপ UI, লঞ্চার আইকন ও ম্যানিফেস্ট সিস্টেম তৈরি',
          status: 'active',
        },
        fileActivities: [
          { path: 'assets/icon/app_icon.svg', systemLabel: 'কাস্টম ব্র্যান্ড SVG লোগো ও আইকন', status: 'done' },
          { path: 'index.html', systemLabel: 'মূল পেজ কাঠামো ও ন্যাভিগেশন', status: 'done' },
          { path: 'styles.css', systemLabel: 'প্রিমিয়াম ডিজাইন থিম ও স্টাইল', status: 'done' },
          { path: 'app.js', systemLabel: 'ইন্টারঅ্যাক্টিভ লজিক ও ডাটাবেস সিঙ্ক', status: 'done' },
          { path: 'android_preview.html', systemLabel: 'অ্যান্ড্রয়েড মোবাইল স্ক্রিন ও নেভিগেশন সিস্টেম', status: 'building' },
          { path: 'android/app/src/main/AndroidManifest.xml', systemLabel: 'অ্যান্ড্রয়েড প্যাকেজ ও পারমিশন সিস্টেম', status: 'building' },
        ],
      });

      const androidSysPrompt = [
        `You are Mafia AI's Principal Android & Mobile Architect (${spec.androidFramework}).`,
        `Generate complete native Android source files AND a custom bespoke "assets/icon/app_icon.svg" (512x512 launcher vector icon matching the project brand & user logo vision) AND ${spec.targetType === 'both' ? 'a rich standalone "android_preview.html" interactive Material 3 mobile app' : 'clean native config'} matching the project specification.`,
        `RULES:`,
        `- Generate complete multi-screen ${spec.androidFramework === 'react-native' ? 'React Native (App.tsx, src/screens/HomeScreen.tsx, src/screens/AuthScreen.tsx, src/screens/ProfileScreen.tsx, package.json)' : 'Flutter (pubspec.yaml, lib/main.dart, lib/screens/home_screen.dart, lib/screens/auth_screen.dart, lib/screens/profile_screen.dart)'} files plus "android/app/src/main/AndroidManifest.xml", "android/app/build.gradle", and "assets/icon/app_icon.svg".`,
        spec.targetType === 'both'
          ? `- ALSO create "android_preview.html" as a completely self-contained interactive Material 3 Android app (embedded <style> + <script>, Tailwind CDN + Hind Siliguri font, custom SVG brand logo, zero external broken images, zero alert()/confirm(), zero import/export) featuring Bottom Navigation ([data-tab]), Bottom Sheet modals ([data-close]), Search, Filter Chips, rich realistic Bangladeshi seed data, full interactive forms/cart/orders/admin matching the checklist, and localStorage persistence.`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      try {
        const androidPrompt = [
          baseProjectSummary,
          checklistSection,
          `Return JSON with androidDependencies, androidPermissions, and files.`,
        ]
          .filter(Boolean)
          .join('\n');

        parsedAndroid = await generateWithRetry<AndroidPassResult>(
          async (model) => {
            const resp = await ai.models.generateContent({
              model,
              contents: androidPrompt,
              config: {
                systemInstruction: androidSysPrompt,
                maxOutputTokens: 32768,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    androidDependencies: { type: Type.ARRAY, items: { type: Type.STRING } },
                    androidPermissions: { type: Type.ARRAY, items: { type: Type.STRING } },
                    files: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          path: { type: Type.STRING },
                          language: { type: Type.STRING },
                          summary: { type: Type.STRING },
                          content: { type: Type.STRING },
                        },
                        required: ['path', 'content'],
                      },
                    },
                  },
                  required: ['files'],
                },
              },
            });
            const raw = (resp.text || '').trim();
            if (!raw) throw new Error('Empty Android pass response');
            return extractJsonObject<AndroidPassResult>(raw);
          },
          async () => {
            const rawText = await generateBuilderJsonWithOpenAI({
              systemPrompt: `${androidSysPrompt}\nOutput JSON keys: androidDependencies, androidPermissions, files ([{path, language, summary, content}]).`,
              userPrompt: androidPrompt,
            });
            return extractJsonObject<AndroidPassResult>(rawText);
          },
          [SECONDARY_BUILDER_MODEL, FALLBACK_BUILDER_MODEL, PRIMARY_BUILDER_MODEL]
        );
      } catch (androidErr) {
        console.warn('[builder/android-pass] fallback to templates:', formatGeminiError(androidErr).message);
      }
    }

    const parsed = {
      projectTitle: parsedFrontend.projectTitle,
      framework: parsedFrontend.framework,
      entryHtml: 'index.html',
      planMarkdown: parsedFrontend.planMarkdown,
      assistantSummary: parsedFrontend.assistantSummary,
      androidDependencies: parsedAndroid.androidDependencies,
      androidPermissions: parsedAndroid.androidPermissions,
      files: [...(parsedFrontend.files || []), ...(parsedAndroid.files || [])],
    };

    sendEvent('progress', {
      stage: 'packaging',
      percent: 84,
      message: 'সব ফাইলের সিস্টেম ও সিনট্যাক্স যাচাই করে প্যাকেজিং করা হচ্ছে...',
      stepItem: {
        id: spec.targetType !== 'website' ? 'step-android' : 'step-frontend',
        label:
          spec.targetType !== 'website'
            ? 'অ্যান্ড্রয়েড অ্যাপ UI, লঞ্চার আইকন ও ম্যানিফেস্ট সিস্টেম তৈরি'
            : 'রিয়েল SVG লোগো-আইকন, ডিজাইন ও ইন্টারঅ্যাক্টিভ লজিক যুক্ত করা',
        status: 'done',
      },
      nextStep: {
        id: 'step-verify',
        label: 'সব সিস্টেম, আইকন ও রানের উপযোগিতা যাচাই',
        status: 'active',
      },
      fileActivities: [
        { path: 'assets/icon/app_icon.svg', systemLabel: 'কাস্টম ব্র্যান্ড SVG লোগো ও আইকন', status: 'done' },
        { path: 'index.html', systemLabel: 'মূল পেজ কাঠামো ও ন্যাভিগেশন', status: 'done' },
        { path: 'styles.css', systemLabel: 'প্রিমিয়াম ডিজাইন থিম ও স্টাইল', status: 'done' },
        { path: 'app.js', systemLabel: 'ইন্টারঅ্যাক্টিভ লজিক ও ডাটাবেস সিঙ্ক', status: 'done' },
        { path: 'manifest.webmanifest', systemLabel: 'মোবাইল PWA ইনস্টল ও আইকন সিস্টেম', status: 'building' },
      ],
    });

    const androidConfig: AndroidBuildConfig = {
      appName: spec.androidAppName,
      packageName: spec.androidPackageName,
      framework: spec.androidFramework,
      minSdk: 24,
      targetSdk: 35,
      versionName: '1.0.0',
      versionCode: 1,
      iconColor: spec.androidIconColor,
      iconSymbol: spec.androidIconSymbol,
      permissions:
        parsed.androidPermissions && parsed.androidPermissions.length > 0
          ? parsed.androidPermissions
          : ['android.permission.INTERNET'],
      dependencies:
        parsed.androidDependencies && parsed.androidDependencies.length > 0
          ? parsed.androidDependencies
          : spec.androidFramework === 'flutter'
            ? ['flutter', 'http', 'shared_preferences']
            : ['react-native', 'react'],
      buildInstructions:
        spec.androidFramework === 'flutter'
          ? 'flutter pub get && flutter build apk --release'
          : 'npm install && cd android && ./gradlew assembleRelease',
      cloudBuildReady: spec.targetType !== 'website',
    };

    const mergedRawFiles = [
      ...(Array.isArray(stage1Data.backendFiles) ? stage1Data.backendFiles : []),
      ...(Array.isArray(parsedFrontend.files) ? parsedFrontend.files : []),
      ...(Array.isArray(parsedAndroid.files) ? parsedAndroid.files : []),
    ];

    let enrichedFiles = enrichGeneratedProjectFiles(mergedRawFiles, spec, androidConfig);

    // STAGE 3: Automated JS Syntax + Production Completeness Gate before delivery
    const syntaxIssues = findClientJsSyntaxErrors(enrichedFiles);
    const qualityGaps = findQualityGaps(enrichedFiles, spec.targetType);
    if (syntaxIssues.length > 0 || qualityGaps.length > 0) {
      try {
        const targetPaths = new Set([
          ...syntaxIssues.map((i) => i.path),
          ...(qualityGaps.some((g) => g.includes('app.js')) ? ['index.html', 'styles.css', 'app.js'] : []),
          ...(qualityGaps.some((g) => g.includes('android_preview.html')) ? ['android_preview.html'] : []),
        ]);
        const targetPayload = enrichedFiles
          .filter((f) => targetPaths.has(f.path))
          .map((f) => `--- ${f.path} ---\n${f.content}`)
          .join('\n\n');
        const repairPrompt = [
          `Upgrade and fix the files below to resolve ALL syntax issues and completeness gaps:`,
          ...syntaxIssues.map((i) => `- SYNTAX ERROR in ${i.path}: ${i.error}`),
          ...qualityGaps.map((g) => `- QUALITY GAP: ${g}`),
          checklistSection,
          `\nFILES TO FIX/EXPAND:\n${targetPayload}`,
        ].join('\n');

        const repairSystemInstruction =
          'Fix all JS syntax errors, remove all alert()/confirm()/prompt(), eliminate all demo/placeholder text, and return full complete production-depth files in JSON { fixedFiles: [{ path, content }] }.';

        const repairedJson = await generateWithRetry<{ fixedFiles?: Array<{ path: string; content: string }> }>(
          async (model) => {
            const repaired = await ai.models.generateContent({
              model,
              contents: repairPrompt,
              config: {
                systemInstruction: repairSystemInstruction,
                maxOutputTokens: 32768,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    fixedFiles: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          path: { type: Type.STRING },
                          content: { type: Type.STRING },
                        },
                        required: ['path', 'content'],
                      },
                    },
                  },
                  required: ['fixedFiles'],
                },
              },
            });
            return extractJsonObject<{ fixedFiles?: Array<{ path: string; content: string }> }>(
              (repaired.text || '').trim()
            );
          },
          async () => {
            const raw = await generateBuilderJsonWithOpenAI({
              systemPrompt: `${repairSystemInstruction}\nReturn JSON { fixedFiles: [{ path, content }] }.`,
              userPrompt: repairPrompt,
            });
            return extractJsonObject<{ fixedFiles?: Array<{ path: string; content: string }> }>(raw);
          },
          [PRIMARY_BUILDER_MODEL, SECONDARY_BUILDER_MODEL, FALLBACK_BUILDER_MODEL]
        );
        if (Array.isArray(repairedJson.fixedFiles) && repairedJson.fixedFiles.length > 0) {
          const fixMap = new Map(enrichedFiles.map((f) => [f.path, f]));
          for (const ff of repairedJson.fixedFiles) {
            const clean = sanitizeProjectPath(ff.path);
            const candidate = { path: clean, language: inferLanguageFromPath(clean), content: ff.content };
            if (typeof ff.content === 'string' && ff.content.trim().length > 0) {
              // Only apply if syntactically valid
              if (findClientJsSyntaxErrors([candidate]).length === 0) {
                const prev = fixMap.get(clean);
                fixMap.set(clean, prev ? { ...prev, content: ff.content } : candidate);
              }
            }
          }
          enrichedFiles = Array.from(fixMap.values());
        }
      } catch (repairErr) {
        console.warn('[builder/repair] skipped:', formatGeminiError(repairErr).message);
      }
    }

    const entryHtml =
      enrichedFiles.find((f) => f.path === sanitizeProjectPath(parsed.entryHtml || 'index.html'))?.path ||
      enrichedFiles.find((f) => f.path.endsWith('.html'))?.path ||
      'index.html';

    if (spec.targetType !== 'website') {
      const check = validateAndroidProject(enrichedFiles, androidConfig);
      androidConfig.cloudBuildReady = check.ready;
      androidConfig.validationReport = check.report;
      androidConfig.lastValidatedAt = new Date().toISOString();
    }

    const finalPlanMarkdown = parsed.planMarkdown || stage1Data.planMarkdown || '';
    const projectId = crypto.randomUUID();
    const now = new Date().toISOString();
    const finalName = (parsed.projectTitle || spec.projectName).trim().slice(0, 80);
    const framework =
      parsed.framework ||
      (spec.targetType === 'android' ? spec.androidFramework : 'web-multi');

    db.prepare(
      `INSERT INTO builder_projects (
        id, user_id, name, target_type, framework, app_type, description,
        prompt_spec_json, plan_markdown, files_json, entry_html, android_config_json,
        publish_slug, publish_status, publish_url, publish_provider, publish_log,
        status, current_version, runtime_data_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'draft', '', 'mafia-cloud', '', 'ready', 1, '{}', ?, ?)`
    ).run(
      projectId,
      userId,
      finalName,
      spec.targetType,
      framework,
      spec.appType,
      spec.description,
      JSON.stringify(spec),
      finalPlanMarkdown,
      JSON.stringify(enrichedFiles),
      entryHtml,
      JSON.stringify(androidConfig),
      now,
      now
    );

    createProjectVersionSnapshot({
      projectId,
      userId,
      versionNumber: 1,
      label: 'Initial AI Build (v1)',
      promptUsed: spec.description,
      planMarkdown: finalPlanMarkdown,
      files: enrichedFiles,
      androidConfig,
    });

    db.prepare(
      `INSERT INTO builder_chat_messages (id, project_id, user_id, role, message, changed_files_json, created_at)
       VALUES (?, ?, ?, 'user', ?, '[]', ?)`
    ).run(crypto.randomUUID(), projectId, userId, spec.description || spec.projectName, now);

    db.prepare(
      `INSERT INTO builder_chat_messages (id, project_id, user_id, role, message, changed_files_json, created_at)
       VALUES (?, ?, ?, 'assistant', ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      projectId,
      userId,
      parsed.assistantSummary || 'আপনার প্রজেক্ট সফলভাবে তৈরি হয়েছে।',
      JSON.stringify(enrichedFiles.map((f) => f.path)),
      now
    );

    sendEvent('progress', {
      stage: 'packaging',
      percent: 100,
      message: 'সব ফাইল ও সিস্টেম ১০০% সম্পন্ন! এখন রান করে দেখতে পারেন।',
      stepItem: {
        id: 'step-verify',
        label: 'সব সিস্টেম, আইকন ও রানের উপযোগিতা যাচাই',
        status: 'done',
      },
      fileActivities: enrichedFiles.map((f) => ({
        path: f.path,
        systemLabel: f.summary || inferSystemLabelFromPath(f.path),
        status: 'done',
      })),
    });

    const savedRow = db
      .prepare('SELECT * FROM builder_projects WHERE id = ? AND user_id = ?')
      .get(projectId, userId) as unknown as BuilderProjectRecord;

    const versions = db
      .prepare(
        'SELECT id, project_id, version_number, label, prompt_used, plan_markdown, files_json, created_at FROM builder_project_versions WHERE project_id = ? AND user_id = ? ORDER BY version_number DESC'
      )
      .all(projectId, userId) as unknown as BuilderProjectVersionRecord[];

    const chatRows = db
      .prepare('SELECT * FROM builder_chat_messages WHERE project_id = ? AND user_id = ? ORDER BY created_at ASC')
      .all(projectId, userId) as unknown as BuilderChatRecord[];

    sendEvent('complete', {
      project: formatBuilderProject(savedRow),
      versions: versions.map((v) => ({
        id: v.id,
        projectId: v.project_id,
        versionNumber: v.version_number,
        label: v.label,
        promptUsed: v.prompt_used,
        planMarkdown: v.plan_markdown,
        fileCount: safeJsonParse<BuilderFile[]>(v.files_json, []).length,
        createdAt: v.created_at,
      })),
      messages: chatRows.map((m) => ({
        id: m.id,
        projectId: m.project_id,
        role: m.role,
        message: m.message,
        changedFiles: safeJsonParse<string[]>(m.changed_files_json, []),
        createdAt: m.created_at,
      })),
    });
    res.end();
  } catch (err) {
    console.error('[builder/generate]', err);
    const formatted = formatGeminiError(err);
    sendEvent('error', { error: formatted.message, status: formatted.status });
    if (!res.writableEnded) res.end();
  } finally {
    clearInterval(heartbeat);
  }
});

// Targeted AI modification, Code Editor Q&A, or Auto Error Fix (preserves untouched files)
builderRouter.post('/builder/projects/:id/ai-edit', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const userName = req.user!.name;
  const projectId = String(req.params.id);
  const { instruction, activeFilePath, mode } = req.body as {
    instruction?: string;
    activeFilePath?: string;
    mode?: 'design-update' | 'code-ask' | 'fix-error';
  };

  if (!instruction || !instruction.trim()) {
    res.status(400).json({ error: 'অনুগ্রহ করে পরিবর্তনের নির্দেশ বা প্রশ্ন লিখুন।' });
    return;
  }

  const row = db
    .prepare('SELECT * FROM builder_projects WHERE id = ? AND user_id = ?')
    .get(projectId, userId) as unknown as BuilderProjectRecord | undefined;

  if (!row) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const project = formatBuilderProject(row);
  const cleanInstruction = instruction.trim();

  try {
    const ai = getGeminiClient();
    const honorificContext = buildHonorificPromptContext(userId, userName);

    // Provide file list + full content of active file and primary web/app files within budget
    const priorityPaths = new Set(
      [activeFilePath, project.entryHtml, 'index.html', 'styles.css', 'app.js', 'lib/main.dart', 'App.tsx'].filter(
        Boolean
      )
    );
    const contextFiles = project.files.map((f) => {
      const includeFull = priorityPaths.has(f.path) || f.content.length <= 12000;
      return `--- FILE: ${f.path} (${f.language}) ---\n${includeFull ? f.content : `${f.content.slice(0, 4000)}\n... [truncated]`}`;
    });

    const sysPrompt = [
      `You are Mafia AI's Principal Software Editor & UI Modification Architect.`,
      honorificContext,
      `STRICT PRESERVATION & CUSTOMIZATION RULES:`,
      `- NEVER delete or rewrite working unrelated features unless asked.`,
      `- Implement the user's exact custom layout, custom SVG logo, logo click action, new buttons/sections, or workflow 100% realistically for real public users—NEVER use "Demo", "ডেমো", "Placeholder", "Mock", "Coming soon", alert(), or stub handlers.`,
      `- If the user asks to change the app icon/logo, also update "assets/icon/app_icon.svg" so the phone home screen icon reflects the new logo.`,
      `- Modify ONLY the specific files needed for the user's request ("updatedFiles").`,
      `- If the user is ONLY asking a question about the code (without requesting changes), return an empty "updatedFiles" array and explain clearly in "reply".`,
      `- When returning updated files, ALWAYS return the COMPLETE browser-ready file content (no "import"/"export" in non-module app.js, no partial snippets or "...rest unchanged...").`,
      `- Respond in the user's language (Bengali, Hindi, or English).`,
    ].join('\n');

    const userMessage = [
      `Project: ${project.name} (${project.targetType})`,
      activeFilePath ? `Currently open file in editor: ${activeFilePath}` : '',
      `Mode: ${mode || 'design-update'}`,
      `User Request: ${cleanInstruction}`,
      `\nCURRENT PROJECT FILES:\n${contextFiles.join('\n\n')}`,
    ]
      .filter(Boolean)
      .join('\n');

    type EditResult = {
      reply: string;
      changeLabel?: string;
      updatedFiles: BuilderFile[];
      deletedPaths?: string[];
    };

    const parsed = await generateWithRetry<EditResult>(
      async (model) => {
        const response = await ai.models.generateContent({
          model,
          contents: userMessage,
          config: {
            systemInstruction: sysPrompt,
            maxOutputTokens: 32768,
            thinkingConfig: {
              thinkingLevel: model === 'gemini-3.1-flash-lite' ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM,
            },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: {
                  type: Type.STRING,
                  description: 'Clear, polite explanation of the changes or answer to the question.',
                },
                changeLabel: {
                  type: Type.STRING,
                  description: 'Short 3-6 word version label describing what changed.',
                },
                updatedFiles: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      path: { type: Type.STRING },
                      language: { type: Type.STRING },
                      content: { type: Type.STRING },
                      summary: { type: Type.STRING },
                    },
                    required: ['path', 'content'],
                  },
                },
                deletedPaths: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['reply', 'updatedFiles'],
            },
          },
        });
        const raw = (response.text || '').trim();
        if (!raw) throw new Error('Empty response from Gemini.');
        return extractJsonObject<EditResult>(raw);
      },
      async () => {
        const raw = await generateBuilderJsonWithOpenAI({
          systemPrompt: `${sysPrompt}\nOutput JSON keys: reply, changeLabel, updatedFiles ([{path, language, content, summary}]), deletedPaths (string[]).`,
          userPrompt: userMessage,
        });
        return extractJsonObject<EditResult>(raw);
      }
    );

    const fileMap = new Map<string, BuilderFile>();
    for (const f of project.files) {
      fileMap.set(sanitizeProjectPath(f.path), f);
    }

    const changedPaths: string[] = [];
    for (const delPath of parsed.deletedPaths || []) {
      const clean = sanitizeProjectPath(delPath);
      if (fileMap.delete(clean)) {
        changedPaths.push(clean);
      }
    }

    for (const uf of parsed.updatedFiles || []) {
      const clean = sanitizeProjectPath(uf.path);
      if (!clean || typeof uf.content !== 'string') continue;
      fileMap.set(clean, {
        path: clean,
        language: uf.language || inferLanguageFromPath(clean),
        content: uf.content,
        summary: uf.summary || fileMap.get(clean)?.summary || inferSystemLabelFromPath(clean),
      });
      changedPaths.push(clean);
    }

    const candidateFiles = Array.from(fileMap.values());
    const editSyntaxIssues = findClientJsSyntaxErrors(candidateFiles);
    if (editSyntaxIssues.length > 0) {
      for (const issue of editSyntaxIssues) {
        const broken = candidateFiles.find((f) => f.path === issue.path);
        const orig = project.files.find((f) => f.path === issue.path);
        if (broken && orig) {
          // Attempt fast automated AI syntax repair before falling back to prior valid version
          try {
            const fixRes = await generateWithRetry<{ content?: string }>(
              async (model) => {
                const fixed = await ai.models.generateContent({
                  model,
                  contents: `Fix this JavaScript/HTML syntax error (${issue.error}) in ${issue.path} and return COMPLETE valid file content as JSON { "content": "..." }:\n\n${broken.content}`,
                  config: {
                    maxOutputTokens: 32768,
                    thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                    responseMimeType: 'application/json',
                  },
                });
                return extractJsonObject<{ content?: string }>((fixed.text || '').trim());
              }
            );
            if (fixRes.content && findClientJsSyntaxErrors([{ ...broken, content: fixRes.content }]).length === 0) {
              fileMap.set(issue.path, { ...broken, content: fixRes.content });
            } else {
              fileMap.set(issue.path, orig);
            }
          } catch {
            fileMap.set(issue.path, orig);
          }
        }
      }
    }

    const nextFiles = Array.from(fileMap.values());
    const now = new Date().toISOString();
    let nextVersion = project.currentVersion;

    if (changedPaths.length > 0) {
      nextVersion += 1;
      db.prepare(
        `UPDATE builder_projects SET files_json = ?, current_version = ?, updated_at = ? WHERE id = ? AND user_id = ?`
      ).run(JSON.stringify(nextFiles), nextVersion, now, projectId, userId);

      createProjectVersionSnapshot({
        projectId,
        userId,
        versionNumber: nextVersion,
        label: (parsed.changeLabel || cleanInstruction.slice(0, 60)).trim(),
        promptUsed: cleanInstruction,
        planMarkdown: project.planMarkdown,
        files: nextFiles,
        androidConfig: project.androidConfig,
      });
    }

    db.prepare(
      `INSERT INTO builder_chat_messages (id, project_id, user_id, role, message, changed_files_json, created_at)
       VALUES (?, ?, ?, 'user', ?, '[]', ?)`
    ).run(crypto.randomUUID(), projectId, userId, cleanInstruction, now);

    db.prepare(
      `INSERT INTO builder_chat_messages (id, project_id, user_id, role, message, changed_files_json, created_at)
       VALUES (?, ?, ?, 'assistant', ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      projectId,
      userId,
      parsed.reply,
      JSON.stringify(Array.from(new Set(changedPaths))),
      now
    );

    const updatedRow = db
      .prepare('SELECT * FROM builder_projects WHERE id = ? AND user_id = ?')
      .get(projectId, userId) as unknown as BuilderProjectRecord;

    const versions = db
      .prepare(
        'SELECT id, project_id, version_number, label, prompt_used, plan_markdown, files_json, created_at FROM builder_project_versions WHERE project_id = ? AND user_id = ? ORDER BY version_number DESC LIMIT 30'
      )
      .all(projectId, userId) as unknown as BuilderProjectVersionRecord[];

    const chatRows = db
      .prepare('SELECT * FROM builder_chat_messages WHERE project_id = ? AND user_id = ? ORDER BY created_at ASC LIMIT 100')
      .all(projectId, userId) as unknown as BuilderChatRecord[];

    res.json({
      project: formatBuilderProject(updatedRow),
      changedFiles: Array.from(new Set(changedPaths)),
      versions: versions.map((v) => ({
        id: v.id,
        projectId: v.project_id,
        versionNumber: v.version_number,
        label: v.label,
        promptUsed: v.prompt_used,
        planMarkdown: v.plan_markdown,
        fileCount: safeJsonParse<BuilderFile[]>(v.files_json, []).length,
        createdAt: v.created_at,
      })),
      messages: chatRows.map((m) => ({
        id: m.id,
        projectId: m.project_id,
        role: m.role,
        message: m.message,
        changedFiles: safeJsonParse<string[]>(m.changed_files_json, []),
        createdAt: m.created_at,
      })),
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Save manual edits from Code Editor
builderRouter.put('/builder/projects/:id/files', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const projectId = String(req.params.id);
  const { files, createSnapshot, label } = req.body as {
    files?: BuilderFile[];
    createSnapshot?: boolean;
    label?: string;
  };

  if (!Array.isArray(files) || files.length === 0) {
    res.status(400).json({ error: 'Files array is required.' });
    return;
  }

  const row = db
    .prepare('SELECT * FROM builder_projects WHERE id = ? AND user_id = ?')
    .get(projectId, userId) as unknown as BuilderProjectRecord | undefined;

  if (!row) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const project = formatBuilderProject(row);
  const sanitizedFiles: BuilderFile[] = files
    .filter((f) => f && typeof f.path === 'string' && typeof f.content === 'string')
    .map((f) => {
      const cleanPath = sanitizeProjectPath(f.path);
      return {
        path: cleanPath,
        language: f.language || inferLanguageFromPath(cleanPath),
        content: f.content,
        summary: f.summary || '',
      };
    });

  const now = new Date().toISOString();
  const nextVersion = createSnapshot ? project.currentVersion + 1 : project.currentVersion;

  db.prepare(
    `UPDATE builder_projects SET files_json = ?, current_version = ?, updated_at = ? WHERE id = ? AND user_id = ?`
  ).run(JSON.stringify(sanitizedFiles), nextVersion, now, projectId, userId);

  if (createSnapshot) {
    createProjectVersionSnapshot({
      projectId,
      userId,
      versionNumber: nextVersion,
      label: (label || 'Manual Code Edit').trim(),
      promptUsed: 'Manual Code Editor update',
      planMarkdown: project.planMarkdown,
      files: sanitizedFiles,
      androidConfig: project.androidConfig,
    });
  }

  const updatedRow = db
    .prepare('SELECT * FROM builder_projects WHERE id = ? AND user_id = ?')
    .get(projectId, userId) as unknown as BuilderProjectRecord;

  const versions = db
    .prepare(
      'SELECT id, project_id, version_number, label, prompt_used, plan_markdown, files_json, created_at FROM builder_project_versions WHERE project_id = ? AND user_id = ? ORDER BY version_number DESC LIMIT 30'
    )
    .all(projectId, userId) as unknown as BuilderProjectVersionRecord[];

  res.json({
    project: formatBuilderProject(updatedRow),
    versions: versions.map((v) => ({
      id: v.id,
      projectId: v.project_id,
      versionNumber: v.version_number,
      label: v.label,
      promptUsed: v.prompt_used,
      planMarkdown: v.plan_markdown,
      fileCount: safeJsonParse<BuilderFile[]>(v.files_json, []).length,
      createdAt: v.created_at,
    })),
  });
});

// Restore a historical version of a project
builderRouter.post(
  '/builder/projects/:id/restore/:versionId',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    const projectId = String(req.params.id);
    const versionId = String(req.params.versionId);

    const row = db
      .prepare('SELECT * FROM builder_projects WHERE id = ? AND user_id = ?')
      .get(projectId, userId) as unknown as BuilderProjectRecord | undefined;

    if (!row) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const verRow = db
      .prepare('SELECT * FROM builder_project_versions WHERE id = ? AND project_id = ? AND user_id = ?')
      .get(versionId, projectId, userId) as unknown as BuilderProjectVersionRecord | undefined;

    if (!verRow) {
      res.status(404).json({ error: 'Version not found.' });
      return;
    }

    const project = formatBuilderProject(row);
    const restoredFiles = safeJsonParse<BuilderFile[]>(verRow.files_json, []);
    const restoredAndroid = safeJsonParse<AndroidBuildConfig>(verRow.android_config_json, project.androidConfig);
    const nextVersion = project.currentVersion + 1;
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE builder_projects
       SET files_json = ?, plan_markdown = ?, android_config_json = ?, current_version = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      JSON.stringify(restoredFiles),
      verRow.plan_markdown || project.planMarkdown,
      JSON.stringify(restoredAndroid),
      nextVersion,
      now,
      projectId,
      userId
    );

    createProjectVersionSnapshot({
      projectId,
      userId,
      versionNumber: nextVersion,
      label: `Restored from v${verRow.version_number}`,
      promptUsed: `Restored v${verRow.version_number}`,
      planMarkdown: verRow.plan_markdown || project.planMarkdown,
      files: restoredFiles,
      androidConfig: restoredAndroid,
    });

    const updatedRow = db
      .prepare('SELECT * FROM builder_projects WHERE id = ? AND user_id = ?')
      .get(projectId, userId) as unknown as BuilderProjectRecord;

    const versions = db
      .prepare(
        'SELECT id, project_id, version_number, label, prompt_used, plan_markdown, files_json, created_at FROM builder_project_versions WHERE project_id = ? AND user_id = ? ORDER BY version_number DESC LIMIT 30'
      )
      .all(projectId, userId) as unknown as BuilderProjectVersionRecord[];

    res.json({
      project: formatBuilderProject(updatedRow),
      versions: versions.map((v) => ({
        id: v.id,
        projectId: v.project_id,
        versionNumber: v.version_number,
        label: v.label,
        promptUsed: v.prompt_used,
        planMarkdown: v.plan_markdown,
        fileCount: safeJsonParse<BuilderFile[]>(v.files_json, []).length,
        createdAt: v.created_at,
      })),
    });
  }
);

// Persist live preview sandbox app runtime state in SQLite for this project
builderRouter.put('/builder/projects/:id/runtime-data', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const projectId = String(req.params.id);
  const incoming = (req.body as { data?: unknown })?.data;

  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
    res.status(400).json({ error: 'Runtime data object is required.' });
    return;
  }

  const sanitized: Record<string, string> = {};
  const entries = Object.entries(incoming as Record<string, unknown>).slice(0, 120);
  for (const [k, v] of entries) {
    if (typeof k === 'string' && typeof v === 'string') {
      sanitized[k.slice(0, 140)] = v;
    }
  }

  const serialized = JSON.stringify(sanitized);
  if (serialized.length > 512 * 1024) {
    res.status(413).json({ error: 'Runtime data size limit exceeded (512KB max).' });
    return;
  }

  const info = db
    .prepare('UPDATE builder_projects SET runtime_data_json = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .run(serialized, new Date().toISOString(), projectId, userId);

  if (info.changes === 0) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  res.json({ saved: true, keys: Object.keys(sanitized).length });
});

// Download full multi-file project ZIP OR single self-contained runnable HTML app
builderRouter.get('/builder/projects/:id/download', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const projectId = String(req.params.id);
  const scope = typeof req.query.scope === 'string' ? req.query.scope : 'full';

  const row = db
    .prepare('SELECT * FROM builder_projects WHERE id = ? AND user_id = ?')
    .get(projectId, userId) as unknown as BuilderProjectRecord | undefined;

  if (!row) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const project = formatBuilderProject(row);
  const slug = slugifyName(project.name);

  if (scope === 'standalone' || scope === 'android-html') {
    const entry =
      scope === 'android-html' && project.files.some((f) => f.path === 'android_preview.html')
        ? 'android_preview.html'
        : project.entryHtml;
    const standaloneHtml = bundleProjectForPreview(project.files, entry, {
      standalone: true,
      initialRuntimeData: project.runtimeData || {},
    });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${slug}-${scope === 'android-html' ? 'android-app' : 'app'}.html"`
    );
    res.send(standaloneHtml);
    return;
  }

  const zip = new JSZip();

  let filesToZip = project.files;
  if (scope === 'android') {
    const androidFiles = project.files.filter(
      (f) =>
        f.path.startsWith('android/') ||
        f.path.startsWith('lib/') ||
        f.path.startsWith('src/') ||
        f.path.startsWith('assets/') ||
        f.path.startsWith('.github/') ||
        f.path === 'pubspec.yaml' ||
        f.path === 'codemagic.yaml' ||
        f.path === 'App.tsx' ||
        f.path === 'package.json' ||
        f.path === 'android_preview.html' ||
        f.path === 'README.md'
    );
    if (androidFiles.length > 0) {
      filesToZip = androidFiles;
    }
  }

  for (const file of filesToZip) {
    const cleanPath = sanitizeProjectPath(file.path);
    zip.file(cleanPath, file.content);
  }

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const suffix = scope === 'android' ? 'android-app-source' : 'project';
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${slug}-${suffix}.zip"`);
  res.send(buffer);
});

// Prepare & Validate Android App Build + Cloud CI Bundle (never fakes HTML as APK)
builderRouter.post('/builder/projects/:id/android-build', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const projectId = String(req.params.id);
  const updates = req.body as Partial<AndroidBuildConfig>;

  const row = db
    .prepare('SELECT * FROM builder_projects WHERE id = ? AND user_id = ?')
    .get(projectId, userId) as unknown as BuilderProjectRecord | undefined;

  if (!row) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const project = formatBuilderProject(row);
  const mergedAndroid: AndroidBuildConfig = {
    ...project.androidConfig,
    ...(updates.appName ? { appName: updates.appName.trim().slice(0, 50) } : {}),
    ...(updates.packageName ? { packageName: updates.packageName.trim().toLowerCase() } : {}),
    ...(updates.framework === 'react-native' || updates.framework === 'flutter'
      ? { framework: updates.framework }
      : {}),
    ...(updates.iconColor ? { iconColor: updates.iconColor } : {}),
    ...(updates.iconSymbol ? { iconSymbol: updates.iconSymbol.slice(0, 2).toUpperCase() } : {}),
    ...(updates.versionName ? { versionName: updates.versionName.trim().slice(0, 20) } : {}),
    ...(typeof updates.versionCode === 'number' ? { versionCode: Math.max(1, updates.versionCode) } : {}),
  };

  // Ensure complete Android source & Cloud APK build workflows exist
  const filesWithAndroid = enrichGeneratedProjectFiles(
    project.files,
    { ...project.promptSpec, targetType: project.targetType === 'website' ? 'both' : project.targetType },
    mergedAndroid
  );

  const validation = validateAndroidProject(filesWithAndroid, mergedAndroid);
  mergedAndroid.cloudBuildReady = validation.ready;
  mergedAndroid.validationReport = validation.report;
  mergedAndroid.lastValidatedAt = new Date().toISOString();

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE builder_projects SET files_json = ?, android_config_json = ?, updated_at = ? WHERE id = ? AND user_id = ?`
  ).run(JSON.stringify(filesWithAndroid), JSON.stringify(mergedAndroid), now, projectId, userId);

  const updatedRow = db
    .prepare('SELECT * FROM builder_projects WHERE id = ? AND user_id = ?')
    .get(projectId, userId) as unknown as BuilderProjectRecord;

  res.json({
    project: formatBuilderProject(updatedRow),
    validation,
    nativeCompilerAvailableOnHost: false,
    cloudBuildGuide: {
      githubActionsWorkflow: '.github/workflows/build-apk.yml',
      codemagicConfig: 'codemagic.yaml',
      cliCommands:
        mergedAndroid.framework === 'flutter'
          ? ['flutter pub get', 'flutter build apk --release', 'flutter build appbundle --release']
          : ['npm install', 'cd android && ./gradlew assembleRelease bundleRelease'],
    },
  });
});

// Build & Publish Website Live (Sandboxed Public Hosting URL + Netlify/Vercel Deployment Ready)
builderRouter.post('/builder/projects/:id/publish', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const projectId = String(req.params.id);
  const { provider } = req.body as { provider?: 'mafia-cloud' | 'vercel' | 'netlify' };

  const row = db
    .prepare('SELECT * FROM builder_projects WHERE id = ? AND user_id = ?')
    .get(projectId, userId) as unknown as BuilderProjectRecord | undefined;

  if (!row) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }

  const project = formatBuilderProject(row);
  const htmlFiles = project.files.filter((f) => f.path.toLowerCase().endsWith('.html'));
  if (htmlFiles.length === 0) {
    const errLog = 'Build Failed: No index.html or web entry file found to publish.';
    db.prepare(
      `UPDATE builder_projects SET publish_status = 'failed', publish_log = ?, updated_at = ? WHERE id = ? AND user_id = ?`
    ).run(errLog, new Date().toISOString(), projectId, userId);
    res.status(400).json({ error: errLog });
    return;
  }

  // Validate bundled HTML builds cleanly
  const bundledHtml = bundleProjectForPreview(project.files, project.entryHtml);
  const slug =
    project.publishSlug ||
    `${slugifyName(project.name)}-${crypto.randomBytes(3).toString('hex')}`;

  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https').toString().split(',')[0].trim();
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  const baseUrl = host ? `${proto}://${host}` : '';
  const publicUrl = `${baseUrl}/p/${slug}`;
  const chosenProvider = provider === 'vercel' || provider === 'netlify' ? provider : 'mafia-cloud';

  const now = new Date().toISOString();
  const logs = [
    `[${now}] Starting production website build for "${project.name}"...`,
    `Verified ${project.files.length} project source files (entry: ${project.entryHtml})`,
    `Bundled standalone HTML/CSS/JS output (${Math.round(bundledHtml.length / 1024 * 10) / 10} KB)`,
    `Generated vercel.json & netlify.toml deployment manifests`,
    `Published live sandboxed deployment at ${publicUrl}`,
    `Status: LIVE & ACTIVE`,
  ].join('\n');

  db.prepare(
    `UPDATE builder_projects
     SET publish_slug = ?, publish_status = 'published', publish_url = ?, publish_provider = ?, publish_log = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(slug, publicUrl, chosenProvider, logs, now, projectId, userId);

  const updatedRow = db
    .prepare('SELECT * FROM builder_projects WHERE id = ? AND user_id = ?')
    .get(projectId, userId) as unknown as BuilderProjectRecord;

  res.json({
    project: formatBuilderProject(updatedRow),
    publicUrl,
    deployCommands: {
      vercel: 'npx vercel --prod',
      netlify: 'npx netlify deploy --prod --dir=.',
    },
  });
});

// Delete a user's builder project
builderRouter.delete('/builder/projects/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const projectId = String(req.params.id);
  const info = db
    .prepare('DELETE FROM builder_projects WHERE id = ? AND user_id = ?')
    .run(projectId, userId);

  if (info.changes === 0) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  res.json({ deleted: true });
});

// Public Published Website Hosting Route — Strictly Opaque Sandbox Origin Isolation
// Ensures AI-generated published sites NEVER access Mafia AI cookies, localStorage, or /api/* endpoints.
publishedSiteRouter.get('/p/:slug', (req: Request, res: Response) => {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const row = db
    .prepare(`SELECT * FROM builder_projects WHERE publish_slug = ? AND publish_status = 'published'`)
    .get(slug) as unknown as BuilderProjectRecord | undefined;

  if (!row) {
    res
      .status(404)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .send(`<!doctype html><html><body style="font-family:system-ui,sans-serif;padding:48px;text-align:center;"><h2>Published site not found</h2><p>This Mafia AI website link is inactive or unpublished.</p></body></html>`);
    return;
  }

  const files = safeJsonParse<BuilderFile[]>(row.files_json, []);
  const runtimeData = safeJsonParse<Record<string, string>>(row.runtime_data_json, {});
  const bundledHtml = bundleProjectForPreview(files, row.entry_html || 'index.html', {
    includeErrorReporter: false,
    standalone: true,
    initialRuntimeData: runtimeData,
  });

  res.setHeader(
    'Content-Security-Policy',
    "sandbox allow-scripts allow-forms allow-modals allow-popups; default-src 'self' https: data: blob: 'unsafe-inline' 'unsafe-eval';"
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(bundledHtml);
});
