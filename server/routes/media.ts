import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { Router, type Request, type Response } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../authMiddleware.ts';
import { db, getUserSettings, resolveSafeUserFile } from '../db.ts';
import { formatGeminiError, getGeminiClient } from '../gemini.ts';
import {
  generateImageWithBfl,
  generateImageWithFal,
  generateImageWithOpenAI,
  generateImageWithReplicate,
  generateVideoWithLuma,
  generateVideoWithRunway,
  getProviderAvailability,
  registerTempMediaToken,
  renderVideoWithShotstack,
  resolveTempMediaToken,
  type ImageProviderId,
  type VideoGenProviderId,
  type VideoRenderProviderId,
} from '../mediaProviders.ts';
import type { FileRecord } from '../types.ts';
import { saveBufferAsUserFile } from './files.ts';

const execFileAsync = promisify(execFile);
export const mediaRouter = Router();

function buildPublicTempMediaUrl(req: Request, filePath: string, mimeType: string): string | null {
  const host = req.get('host') || '';
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  const rawBase = process.env.APP_URL?.trim() || `${proto}://${host}`;
  try {
    const parsed = new URL(rawBase);
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname.startsWith('192.168.') ||
      hostname.startsWith('10.')
    ) {
      return null;
    }
    const token = registerTempMediaToken(filePath, mimeType);
    return `${parsed.origin}/api/public-media-temp/${token}`;
  } catch {
    return null;
  }
}

async function hasAudioStream(filePath: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', filePath],
      { timeout: 10000 }
    );
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

async function getVideoDurationSec(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
      { timeout: 10000 }
    );
    const val = parseFloat(stdout.trim());
    return Number.isFinite(val) && val > 0 ? val : 5;
  } catch {
    return 5;
  }
}

const DEJAVU_FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';

function recordMediaHistory(params: {
  userId: string;
  type: 'image' | 'video';
  action: string;
  prompt: string;
  inputFileId?: string | null;
  outputFileId?: string | null;
  extra?: Record<string, unknown>;
}) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO media_history (id, user_id, type, action, prompt, input_file_id, output_file_id, params_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.userId,
    params.type,
    params.action,
    params.prompt,
    params.inputFileId ?? null,
    params.outputFileId ?? null,
    JSON.stringify(params.extra ?? {}),
    now
  );
  return id;
}

function getUserFileBuffer(userId: string, fileId: string): { record: FileRecord; path: string; buffer: Buffer } | null {
  const row = db
    .prepare('SELECT * FROM files WHERE id = ? AND user_id = ?')
    .get(fileId, userId) as FileRecord | undefined;
  if (!row) return null;
  const fullPath = resolveSafeUserFile(userId, row.stored_name);
  if (!fs.existsSync(fullPath)) return null;
  return { record: row, path: fullPath, buffer: fs.readFileSync(fullPath) };
}

/* ==================== PROVIDERS STATUS & EPHEMERAL CLOUD MEDIA ==================== */

mediaRouter.get('/providers/status', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  res.json({ providers: getProviderAvailability() });
});

mediaRouter.get('/public-media-temp/:token', (req: Request, res: Response) => {
  const token = String(req.params.token || '');
  if (!/^[a-f0-9]{40}$/i.test(token)) {
    res.status(400).send('Invalid media token');
    return;
  }
  const entry = resolveTempMediaToken(token);
  if (!entry || !fs.existsSync(entry.filePath)) {
    res.status(404).send('Temporary media expired or unavailable');
    return;
  }
  res.setHeader('Content-Type', entry.mimeType);
  res.setHeader('Cache-Control', 'no-store');
  fs.createReadStream(entry.filePath).pipe(res);
});

/* ==================== IMAGE STUDIO ==================== */

mediaRouter.get('/images/history', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT * FROM media_history WHERE user_id = ? AND type = 'image' ORDER BY created_at DESC LIMIT 60`
    )
    .all(req.user!.id) as Array<{
    id: string;
    action: string;
    prompt: string;
    input_file_id: string | null;
    output_file_id: string | null;
    params_json: string;
    created_at: string;
  }>;

  res.json({
    items: rows.map((r) => ({
      id: r.id,
      action: r.action,
      prompt: r.prompt,
      inputUrl: r.input_file_id ? `/api/files/${r.input_file_id}` : null,
      outputUrl: r.output_file_id ? `/api/files/${r.output_file_id}` : null,
      inputFileId: r.input_file_id,
      outputFileId: r.output_file_id,
      params: (() => {
        try {
          return JSON.parse(r.params_json || '{}');
        } catch {
          return {};
        }
      })(),
      createdAt: r.created_at,
    })),
  });
});

mediaRouter.post('/images/generate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const settings = getUserSettings(userId);
  const { prompt, model, aspectRatio, quality, provider } = req.body as {
    prompt?: string;
    model?: string;
    aspectRatio?: string;
    quality?: string;
    provider?: ImageProviderId;
  };

  if (!prompt || !prompt.trim()) {
    res.status(400).json({ error: 'Please describe the image you want to generate.' });
    return;
  }

  const chosenProvider: ImageProviderId =
    provider === 'gemini' ||
    provider === 'bfl' ||
    provider === 'fal' ||
    provider === 'replicate' ||
    provider === 'openai'
      ? provider
      : 'auto';

  const chosenModel =
    model === 'gemini-nano-banana-2.1' || model === 'gemini-3.1-flash-lite-image'
      ? model
      : settings.image.defaultModel;
  const chosenRatio = aspectRatio || settings.image.aspectRatio || '1:1';
  const chosenQuality = quality || settings.image.quality || '1K';
  const avail = getProviderAvailability();

  const missingKeyMsg: Record<string, string> = {
    bfl: 'BFL FLUX key (BFL_API_KEY) is not configured in Settings > Secrets.',
    fal: 'Fal.ai key (FAL_KEY) is not configured in Settings > Secrets.',
    replicate: 'Replicate token (REPLICATE_API_TOKEN) is not configured in Settings > Secrets.',
    openai: 'OpenAI key (OPENAI_API_KEY) is not configured in Settings > Secrets.',
  };

  if (chosenProvider !== 'auto' && chosenProvider !== 'gemini' && !avail[chosenProvider]) {
    res.status(400).json({ error: missingKeyMsg[chosenProvider] });
    return;
  }

  try {
    let outBuffer: Buffer | null = null;
    let imageMime = 'image/png';
    let caption = '';
    let usedProvider = chosenProvider === 'auto' ? 'gemini' : chosenProvider;

    const runGeminiImage = async () => {
      const ai = getGeminiClient();
      const config: Record<string, unknown> = {
        imageConfig: {
          aspectRatio: chosenRatio,
          ...(chosenModel === 'gemini-nano-banana-2.1' && ['1K', '2K', '4K'].includes(chosenQuality)
            ? { imageSize: chosenQuality }
            : {}),
        },
      };
      const response = await ai.models.generateContent({
        model: chosenModel,
        contents: {
          parts: [{ text: prompt.trim() }],
        },
        config,
      });

      let b64: string | null = null;
      let mime = 'image/png';
      let txt = '';
      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data && !b64) {
          b64 = part.inlineData.data;
          mime = part.inlineData.mimeType ?? 'image/png';
        } else if (part.text) {
          txt += part.text;
        }
      }
      if (!b64) throw new Error(txt || 'The image model did not return an image.');
      return { buffer: Buffer.from(b64, 'base64'), mimeType: mime, caption: txt };
    };

    if (chosenProvider === 'bfl') {
      const out = await generateImageWithBfl({ prompt: prompt.trim(), aspectRatio: chosenRatio });
      outBuffer = out.buffer;
      imageMime = out.mimeType;
    } else if (chosenProvider === 'fal') {
      const out = await generateImageWithFal({ prompt: prompt.trim(), aspectRatio: chosenRatio });
      outBuffer = out.buffer;
      imageMime = out.mimeType;
    } else if (chosenProvider === 'replicate') {
      const out = await generateImageWithReplicate({ prompt: prompt.trim(), aspectRatio: chosenRatio });
      outBuffer = out.buffer;
      imageMime = out.mimeType;
    } else if (chosenProvider === 'openai') {
      const out = await generateImageWithOpenAI({ prompt: prompt.trim(), aspectRatio: chosenRatio });
      outBuffer = out.buffer;
      imageMime = out.mimeType;
    } else {
      try {
        const out = await runGeminiImage();
        outBuffer = out.buffer;
        imageMime = out.mimeType;
        caption = out.caption;
        usedProvider = 'gemini';
      } catch (gemErr) {
        if (chosenProvider === 'gemini') throw gemErr;
        if (avail.bfl) {
          const out = await generateImageWithBfl({ prompt: prompt.trim(), aspectRatio: chosenRatio });
          outBuffer = out.buffer;
          imageMime = out.mimeType;
          usedProvider = 'bfl';
        } else if (avail.fal) {
          const out = await generateImageWithFal({ prompt: prompt.trim(), aspectRatio: chosenRatio });
          outBuffer = out.buffer;
          imageMime = out.mimeType;
          usedProvider = 'fal';
        } else if (avail.openai) {
          const out = await generateImageWithOpenAI({ prompt: prompt.trim(), aspectRatio: chosenRatio });
          outBuffer = out.buffer;
          imageMime = out.mimeType;
          usedProvider = 'openai';
        } else if (avail.replicate) {
          const out = await generateImageWithReplicate({ prompt: prompt.trim(), aspectRatio: chosenRatio });
          outBuffer = out.buffer;
          imageMime = out.mimeType;
          usedProvider = 'replicate';
        } else {
          throw gemErr;
        }
      }
    }

    if (!outBuffer) {
      res.status(502).json({ error: caption || 'The image model did not return an image.' });
      return;
    }

    const ext = imageMime.includes('jpeg') ? 'jpg' : imageMime.includes('webp') ? 'webp' : 'png';
    const savedFile = saveBufferAsUserFile({
      userId,
      buffer: outBuffer,
      originalName: `sweetex-img-${Date.now()}.${ext}`,
      mimeType: imageMime,
      category: 'image',
      metadata: { prompt: prompt.trim(), model: chosenModel, provider: usedProvider, aspectRatio: chosenRatio },
    });

    const historyId = recordMediaHistory({
      userId,
      type: 'image',
      action: 'generate',
      prompt: prompt.trim(),
      outputFileId: savedFile.id,
      extra: { model: chosenModel, provider: usedProvider, aspectRatio: chosenRatio, quality: chosenQuality },
    });

    res.json({
      item: {
        id: historyId,
        action: 'generate',
        prompt: prompt.trim(),
        inputUrl: null,
        outputUrl: `/api/files/${savedFile.id}`,
        outputFileId: savedFile.id,
        caption,
        params: { model: chosenModel, provider: usedProvider },
        createdAt: savedFile.created_at,
      },
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

mediaRouter.post('/images/edit', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const settings = getUserSettings(userId);
  const { fileId, action, prompt, model, provider, aspectRatio } = req.body as {
    fileId?: string;
    action?: string;
    prompt?: string;
    model?: string;
    provider?: ImageProviderId;
    aspectRatio?: string;
  };

  if (!fileId) {
    res.status(400).json({ error: 'Please upload or select a source image first.' });
    return;
  }

  const source = getUserFileBuffer(userId, fileId);
  if (!source) {
    res.status(404).json({ error: 'Source image file not found.' });
    return;
  }

  const cleanAction = action || 'edit';
  const userPrompt = (prompt || '').trim();
  const actionPromptMap: Record<string, string> = {
    edit: userPrompt || 'Enhance this image cleanly.',
    image_to_image: userPrompt || 'Create a stylized artistic reinterpretation preserving composition.',
    bg_remove: 'Remove the background completely and place the main subject cleanly on a pure solid white studio background with crisp edges.',
    bg_replace: `Keep the main subject intact and replace the background with: ${userPrompt || 'a clean modern architectural studio'}`,
    obj_remove: `Remove the specified object cleanly and seamlessly inpaint the background: ${userPrompt}`,
    obj_add: `Seamlessly add the requested object with matching lighting and perspective: ${userPrompt}`,
    enhance: 'Enhance clarity, lighting balance, sharpness, and natural color fidelity while keeping the subject authentic.',
    upscale: 'Upscale and refine fine surface textures and crisp edge details at high resolution.',
    variation: `Create a creative visual variation of this image${userPrompt ? `: ${userPrompt}` : ''}.`,
  };

  const fullInstruction = actionPromptMap[cleanAction] || userPrompt || 'Edit this image.';
  const chosenModel =
    model === 'gemini-nano-banana-2.1' || model === 'gemini-3.1-flash-lite-image'
      ? model
      : settings.image.defaultModel;
  const chosenRatio = aspectRatio || settings.image.aspectRatio || '1:1';
  const chosenProvider: ImageProviderId =
    provider === 'gemini' ||
    provider === 'bfl' ||
    provider === 'fal' ||
    provider === 'replicate' ||
    provider === 'openai'
      ? provider
      : 'auto';

  const avail = getProviderAvailability();
  if (chosenProvider !== 'auto' && chosenProvider !== 'gemini' && !avail[chosenProvider]) {
    res.status(400).json({
      error: `Selected provider (${chosenProvider.toUpperCase()}) API key is not configured in Settings > Secrets.`,
    });
    return;
  }

  const sourceB64 = source.buffer.toString('base64');
  const sourceMime = source.record.mime_type || 'image/png';
  const sourceDataUrl = `data:${sourceMime};base64,${sourceB64}`;

  try {
    let outBuffer: Buffer | null = null;
    let imageMime = 'image/png';
    let usedProvider = chosenProvider === 'auto' ? 'gemini' : chosenProvider;

    const runGeminiEdit = async () => {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: chosenModel,
        contents: {
          parts: [
            {
              inlineData: {
                data: sourceB64,
                mimeType: sourceMime,
              },
            },
            { text: fullInstruction },
          ],
        },
      });
      let b64: string | null = null;
      let mime = 'image/png';
      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          b64 = part.inlineData.data;
          mime = part.inlineData.mimeType ?? 'image/png';
          break;
        }
      }
      if (!b64) throw new Error('The image editing model did not return an edited image.');
      return { buffer: Buffer.from(b64, 'base64'), mimeType: mime };
    };

    if (chosenProvider === 'bfl') {
      const out = await generateImageWithBfl({
        prompt: fullInstruction,
        aspectRatio: chosenRatio,
        inputImageBase64: sourceB64,
      });
      outBuffer = out.buffer;
      imageMime = out.mimeType;
    } else if (chosenProvider === 'fal') {
      const out = await generateImageWithFal({
        prompt: fullInstruction,
        action: cleanAction,
        aspectRatio: chosenRatio,
        inputImageDataUrl: sourceDataUrl,
      });
      outBuffer = out.buffer;
      imageMime = out.mimeType;
    } else if (chosenProvider === 'replicate') {
      const out = await generateImageWithReplicate({
        prompt: fullInstruction,
        action: cleanAction,
        aspectRatio: chosenRatio,
        inputImageDataUrl: sourceDataUrl,
      });
      outBuffer = out.buffer;
      imageMime = out.mimeType;
    } else if (chosenProvider === 'openai') {
      const out = await generateImageWithOpenAI({
        prompt: fullInstruction,
        aspectRatio: chosenRatio,
        inputImageBuffer: source.buffer,
        inputMime: sourceMime,
      });
      outBuffer = out.buffer;
      imageMime = out.mimeType;
    } else {
      try {
        const out = await runGeminiEdit();
        outBuffer = out.buffer;
        imageMime = out.mimeType;
        usedProvider = 'gemini';
      } catch (gemErr) {
        if (avail.fal && cleanAction === 'bg_remove') {
          const out = await generateImageWithFal({
            prompt: fullInstruction,
            action: cleanAction,
            aspectRatio: chosenRatio,
            inputImageDataUrl: sourceDataUrl,
          });
          outBuffer = out.buffer;
          imageMime = out.mimeType;
          usedProvider = 'fal';
        } else if (avail.replicate && cleanAction === 'upscale') {
          const out = await generateImageWithReplicate({
            prompt: fullInstruction,
            action: cleanAction,
            aspectRatio: chosenRatio,
            inputImageDataUrl: sourceDataUrl,
          });
          outBuffer = out.buffer;
          imageMime = out.mimeType;
          usedProvider = 'replicate';
        } else if (avail.fal && cleanAction === 'upscale') {
          const out = await generateImageWithFal({
            prompt: fullInstruction,
            action: cleanAction,
            aspectRatio: chosenRatio,
            inputImageDataUrl: sourceDataUrl,
          });
          outBuffer = out.buffer;
          imageMime = out.mimeType;
          usedProvider = 'fal';
        } else if (avail.bfl) {
          const out = await generateImageWithBfl({
            prompt: fullInstruction,
            aspectRatio: chosenRatio,
            inputImageBase64: sourceB64,
          });
          outBuffer = out.buffer;
          imageMime = out.mimeType;
          usedProvider = 'bfl';
        } else if (avail.openai) {
          const out = await generateImageWithOpenAI({
            prompt: fullInstruction,
            aspectRatio: chosenRatio,
            inputImageBuffer: source.buffer,
            inputMime: sourceMime,
          });
          outBuffer = out.buffer;
          imageMime = out.mimeType;
          usedProvider = 'openai';
        } else {
          throw gemErr;
        }
      }
    }

    if (!outBuffer) {
      res.status(502).json({ error: 'The image editing model did not return an edited image.' });
      return;
    }

    const ext = imageMime.includes('jpeg') ? 'jpg' : imageMime.includes('webp') ? 'webp' : 'png';
    const savedFile = saveBufferAsUserFile({
      userId,
      buffer: outBuffer,
      originalName: `sweetex-${cleanAction}-${Date.now()}.${ext}`,
      mimeType: imageMime,
      category: 'image',
      metadata: { action: cleanAction, sourceFileId: fileId, prompt: userPrompt, provider: usedProvider },
    });

    const historyId = recordMediaHistory({
      userId,
      type: 'image',
      action: cleanAction,
      prompt: fullInstruction,
      inputFileId: fileId,
      outputFileId: savedFile.id,
      extra: { model: chosenModel, provider: usedProvider },
    });

    res.json({
      item: {
        id: historyId,
        action: cleanAction,
        prompt: fullInstruction,
        inputUrl: `/api/files/${fileId}`,
        outputUrl: `/api/files/${savedFile.id}`,
        inputFileId: fileId,
        outputFileId: savedFile.id,
        params: { model: chosenModel, provider: usedProvider },
        createdAt: savedFile.created_at,
      },
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

mediaRouter.post('/images/process-local', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const {
    fileId,
    operation,
    width,
    height,
    brightness,
    contrast,
    saturation,
    sharpen,
    grayscale,
    format,
  } = req.body as {
    fileId?: string;
    operation?: string;
    width?: number;
    height?: number;
    brightness?: number;
    contrast?: number;
    saturation?: number;
    sharpen?: boolean;
    grayscale?: boolean;
    format?: 'png' | 'jpg' | 'webp';
  };

  if (!fileId) {
    res.status(400).json({ error: 'Please upload or select an image first.' });
    return;
  }
  const source = getUserFileBuffer(userId, fileId);
  if (!source) {
    res.status(404).json({ error: 'Image file not found.' });
    return;
  }

  const outExt = format === 'jpg' || format === 'webp' ? format : 'png';
  const outMime = outExt === 'jpg' ? 'image/jpeg' : outExt === 'webp' ? 'image/webp' : 'image/png';
  const tmpOut = path.join(os.tmpdir(), `sweetex-img-${crypto.randomUUID()}.${outExt}`);

  const filters: string[] = [];
  if (operation === 'upscale_2x') {
    filters.push('scale=iw*2:ih*2:flags=lanczos', 'unsharp=5:5:1.0:5:5:0.0');
  } else if (width && height && width > 0 && height > 0) {
    filters.push(`scale=${Math.min(4096, Math.round(width))}:${Math.min(4096, Math.round(height))}:flags=lanczos`);
  }

  const b = typeof brightness === 'number' ? Math.max(-1, Math.min(1, brightness)) : 0;
  const c = typeof contrast === 'number' ? Math.max(0.2, Math.min(3, contrast)) : 1;
  const s = typeof saturation === 'number' ? Math.max(0, Math.min(3, saturation)) : 1;
  if (b !== 0 || c !== 1 || s !== 1) {
    filters.push(`eq=brightness=${b}:contrast=${c}:saturation=${s}`);
  }
  if (sharpen || operation === 'enhance_local') {
    filters.push('unsharp=5:5:1.15:5:5:0.0');
  }
  if (grayscale) {
    filters.push('format=gray');
  }

  const args = ['-y', '-i', source.path];
  if (filters.length > 0) {
    args.push('-vf', filters.join(','));
  }
  args.push('-frames:v', '1', tmpOut);

  try {
    await execFileAsync('ffmpeg', args, { timeout: 30000 });
    const outBuffer = fs.readFileSync(tmpOut);
    fs.unlinkSync(tmpOut);

    const savedFile = saveBufferAsUserFile({
      userId,
      buffer: outBuffer,
      originalName: `sweetex-processed-${Date.now()}.${outExt}`,
      mimeType: outMime,
      category: 'image',
      metadata: { operation: operation || 'local_adjust', sourceFileId: fileId },
    });

    const historyId = recordMediaHistory({
      userId,
      type: 'image',
      action: operation || 'enhance',
      prompt: `Local Studio Engine: ${operation || 'adjustments'}`,
      inputFileId: fileId,
      outputFileId: savedFile.id,
    });

    res.json({
      item: {
        id: historyId,
        action: operation || 'enhance',
        prompt: `Studio Engine: ${operation || 'adjustments'}`,
        inputUrl: `/api/files/${fileId}`,
        outputUrl: `/api/files/${savedFile.id}`,
        inputFileId: fileId,
        outputFileId: savedFile.id,
        createdAt: savedFile.created_at,
      },
    });
  } catch (err) {
    if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
    res.status(500).json({
      error: `Image processing failed: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
});

/* ==================== VIDEO STUDIO ==================== */

mediaRouter.get('/videos/history', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT * FROM media_history WHERE user_id = ? AND type = 'video' ORDER BY created_at DESC LIMIT 60`
    )
    .all(req.user!.id) as Array<{
    id: string;
    action: string;
    prompt: string;
    input_file_id: string | null;
    output_file_id: string | null;
    params_json: string;
    created_at: string;
  }>;

  res.json({
    items: rows.map((r) => ({
      id: r.id,
      action: r.action,
      prompt: r.prompt,
      inputUrl: r.input_file_id ? `/api/files/${r.input_file_id}` : null,
      outputUrl: r.output_file_id ? `/api/files/${r.output_file_id}` : null,
      inputFileId: r.input_file_id,
      outputFileId: r.output_file_id,
      params: (() => {
        try {
          return JSON.parse(r.params_json || '{}');
        } catch {
          return {};
        }
      })(),
      createdAt: r.created_at,
    })),
  });
});

mediaRouter.post('/videos/generate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const settings = getUserSettings(userId);
  const { prompt, mode, imageFileId, aspectRatio, duration, resolution, provider } = req.body as {
    prompt?: string;
    mode?: 'text_to_video' | 'image_to_video';
    imageFileId?: string;
    aspectRatio?: '16:9' | '9:16';
    duration?: string;
    resolution?: string;
    provider?: VideoGenProviderId;
  };

  if (!prompt || !prompt.trim()) {
    res.status(400).json({ error: 'Please describe the video scene you want to generate.' });
    return;
  }

  const chosenProvider: VideoGenProviderId =
    provider === 'gemini' || provider === 'runway' || provider === 'luma' ? provider : 'auto';
  const avail = getProviderAvailability();
  if (chosenProvider !== 'auto' && chosenProvider !== 'gemini' && !avail[chosenProvider]) {
    res.status(400).json({
      error: `Selected video engine (${chosenProvider.toUpperCase()}) API key is not configured in Settings > Secrets.`,
    });
    return;
  }

  const chosenRatio = aspectRatio === '9:16' ? '9:16' : '16:9';
  const chosenDuration = duration || '5s';
  const durationSec = parseInt(chosenDuration, 10) || 5;
  const chosenRes = resolution || settings.video.quality || '720p';

  let refImg: ReturnType<typeof getUserFileBuffer> = null;
  if (mode === 'image_to_video' && imageFileId) {
    refImg = getUserFileBuffer(userId, imageFileId);
    if (!refImg) {
      res.status(404).json({ error: 'Reference image not found.' });
      return;
    }
  }

  try {
    let outBuffer: Buffer | null = null;
    let outMime = 'video/mp4';
    let usedProvider = chosenProvider === 'auto' ? 'gemini' : chosenProvider;

    const runGeminiVideo = async () => {
      const ai = getGeminiClient();
      let inputPayload: unknown = prompt.trim();
      if (refImg) {
        inputPayload = [
          {
            type: 'image',
            mime_type: refImg.record.mime_type || 'image/png',
            data: refImg.buffer.toString('base64'),
          },
          {
            type: 'text',
            text: prompt.trim(),
          },
        ];
      }

      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          input: inputPayload as string,
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: chosenRatio,
            duration: chosenDuration,
            resolution: chosenRes,
          } as Record<string, unknown>,
        },
        { timeout: 300000 }
      );

      const videoPart = interaction.output_video;
      if (!videoPart?.data) {
        throw new Error('Video generation returned no video payload.');
      }
      return {
        buffer: Buffer.from(videoPart.data, 'base64'),
        mimeType: videoPart.mime_type || 'video/mp4',
      };
    };

    const refImageDataUrl = refImg
      ? `data:${refImg.record.mime_type || 'image/png'};base64,${refImg.buffer.toString('base64')}`
      : undefined;

    if (chosenProvider === 'runway') {
      const out = await generateVideoWithRunway({
        prompt: prompt.trim(),
        aspectRatio: chosenRatio,
        durationSec,
        imageDataUrl: refImageDataUrl,
      });
      outBuffer = out.buffer;
      outMime = out.mimeType;
    } else if (chosenProvider === 'luma') {
      const imagePublicUrl = refImg
        ? buildPublicTempMediaUrl(req, refImg.path, refImg.record.mime_type || 'image/png') || undefined
        : undefined;
      if (refImg && !imagePublicUrl) {
        res.status(400).json({
          error: 'Luma Image-to-Video requires a public HTTPS URL. Please run on a public URL or use Text-to-Video / Runway / Mafia AI.',
        });
        return;
      }
      const out = await generateVideoWithLuma({
        prompt: prompt.trim(),
        aspectRatio: chosenRatio,
        imagePublicUrl,
      });
      outBuffer = out.buffer;
      outMime = out.mimeType;
    } else {
      try {
        const out = await runGeminiVideo();
        outBuffer = out.buffer;
        outMime = out.mimeType;
        usedProvider = 'gemini';
      } catch (gemErr) {
        if (chosenProvider === 'gemini') throw gemErr;
        if (avail.runway) {
          const out = await generateVideoWithRunway({
            prompt: prompt.trim(),
            aspectRatio: chosenRatio,
            durationSec,
            imageDataUrl: refImageDataUrl,
          });
          outBuffer = out.buffer;
          outMime = out.mimeType;
          usedProvider = 'runway';
        } else if (avail.luma) {
          const out = await generateVideoWithLuma({
            prompt: prompt.trim(),
            aspectRatio: chosenRatio,
          });
          outBuffer = out.buffer;
          outMime = out.mimeType;
          usedProvider = 'luma';
        } else {
          throw gemErr;
        }
      }
    }

    if (!outBuffer) {
      res.status(502).json({ error: 'Video generation returned no video payload.' });
      return;
    }

    const savedFile = saveBufferAsUserFile({
      userId,
      buffer: outBuffer,
      originalName: `sweetex-video-${Date.now()}.mp4`,
      mimeType: outMime,
      category: 'video',
      metadata: { prompt: prompt.trim(), mode: mode || 'text_to_video', resolution: chosenRes, provider: usedProvider },
    });

    const historyId = recordMediaHistory({
      userId,
      type: 'video',
      action: mode || 'text_to_video',
      prompt: prompt.trim(),
      inputFileId: imageFileId ?? null,
      outputFileId: savedFile.id,
      extra: { aspectRatio: chosenRatio, duration: chosenDuration, resolution: chosenRes, provider: usedProvider },
    });

    res.json({
      item: {
        id: historyId,
        action: mode || 'text_to_video',
        prompt: prompt.trim(),
        outputUrl: `/api/files/${savedFile.id}`,
        outputFileId: savedFile.id,
        params: { provider: usedProvider, aspectRatio: chosenRatio },
        createdAt: savedFile.created_at,
      },
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

mediaRouter.post('/videos/auto-subtitles', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { fileId } = req.body as { fileId?: string };
  if (!fileId) {
    res.status(400).json({ error: 'Video file ID is required.' });
    return;
  }

  const src = getUserFileBuffer(userId, fileId);
  if (!src) {
    res.status(404).json({ error: 'Video file not found.' });
    return;
  }

  const tmpAudio = path.join(os.tmpdir(), `sweetex-sub-${crypto.randomUUID()}.mp3`);
  try {
    await execFileAsync(
      'ffmpeg',
      ['-y', '-i', src.path, '-vn', '-acodec', 'libmp3lame', '-ar', '16000', '-ac', '1', tmpAudio],
      { timeout: 60000 }
    );
    const audioBuf = fs.readFileSync(tmpAudio);
    fs.unlinkSync(tmpAudio);

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'audio/mp3',
              data: audioBuf.toString('base64'),
            },
          },
          {
            text: 'Generate accurate SRT subtitle blocks with timestamps for this audio (supporting Bengali and English). Return ONLY valid SRT format.',
          },
        ],
      },
    });

    res.json({ srt: (response.text ?? '').trim() });
  } catch (err) {
    if (fs.existsSync(tmpAudio)) fs.unlinkSync(tmpAudio);
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('does not contain any stream') || msg.includes('Output file is empty')) {
      res.status(400).json({ error: 'This video does not have an audio track to transcribe.' });
      return;
    }
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

mediaRouter.post('/videos/process', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const settings = getUserSettings(userId);
  const {
    fileId,
    secondFileId,
    musicFileId,
    operation,
    transitionType,
    renderProvider,
    startTime,
    endTime,
    splitTime,
    cropW,
    cropH,
    cropX,
    cropY,
    resolution,
    speed,
    overlayText,
    overlayPosition,
    overlayColor,
    subtitlesSrt,
    muteOriginal,
    originalVolume,
    voiceoverText,
    voiceoverFileId,
    exportFormat,
  } = req.body as {
    fileId?: string;
    secondFileId?: string;
    musicFileId?: string;
    operation?: string;
    transitionType?: 'fade' | 'wipeleft' | 'slideright';
    renderProvider?: VideoRenderProviderId;
    startTime?: number;
    endTime?: number;
    splitTime?: number;
    cropW?: number;
    cropH?: number;
    cropX?: number;
    cropY?: number;
    resolution?: '480p' | '720p' | '1080p' | '9:16' | '1:1';
    speed?: number;
    overlayText?: string;
    overlayPosition?: 'top' | 'center' | 'bottom';
    overlayColor?: string;
    subtitlesSrt?: string;
    muteOriginal?: boolean;
    originalVolume?: number;
    voiceoverText?: string;
    voiceoverFileId?: string;
    exportFormat?: 'mp4' | 'webm' | 'mov';
  };

  if (!fileId) {
    res.status(400).json({ error: 'Please select or upload a video first.' });
    return;
  }

  const src = getUserFileBuffer(userId, fileId);
  if (!src) {
    res.status(404).json({ error: 'Source video file not found.' });
    return;
  }

  const fmt = exportFormat || settings.video.exportFormat || 'mp4';
  const outMime =
    fmt === 'webm' ? 'video/webm' : fmt === 'mov' ? 'video/quicktime' : 'video/mp4';

  const tempFiles: string[] = [];
  const makeTmp = (ext: string) => {
    const p = path.join(os.tmpdir(), `sweetex-vid-${crypto.randomUUID()}.${ext}`);
    tempFiles.push(p);
    return p;
  };

  const cleanup = () => {
    for (const p of tempFiles) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // ignore
      }
    }
  };

  try {
    // 1. SPLIT operation produces 2 files
    if (operation === 'split') {
      const t = Math.max(0.5, Number(splitTime) || 2);
      const part1Path = makeTmp(fmt);
      const part2Path = makeTmp(fmt);

      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', src.path, '-t', String(t), '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'aac', part1Path],
        { timeout: 120000 }
      );
      await execFileAsync(
        'ffmpeg',
        ['-y', '-ss', String(t), '-i', src.path, '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'aac', part2Path],
        { timeout: 120000 }
      );

      const f1 = saveBufferAsUserFile({
        userId,
        buffer: fs.readFileSync(part1Path),
        originalName: `split-part1-${Date.now()}.${fmt}`,
        mimeType: outMime,
        category: 'video',
      });
      const f2 = saveBufferAsUserFile({
        userId,
        buffer: fs.readFileSync(part2Path),
        originalName: `split-part2-${Date.now()}.${fmt}`,
        mimeType: outMime,
        category: 'video',
      });

      const h1 = recordMediaHistory({
        userId,
        type: 'video',
        action: 'split',
        prompt: `Split Part 1 (0s – ${t}s)`,
        inputFileId: fileId,
        outputFileId: f1.id,
      });
      const h2 = recordMediaHistory({
        userId,
        type: 'video',
        action: 'split',
        prompt: `Split Part 2 (${t}s – end)`,
        inputFileId: fileId,
        outputFileId: f2.id,
      });

      cleanup();
      res.json({
        items: [
          {
            id: h1,
            action: 'split',
            prompt: `Split Part 1 (0s – ${t}s)`,
            outputUrl: `/api/files/${f1.id}`,
            outputFileId: f1.id,
            createdAt: f1.created_at,
          },
          {
            id: h2,
            action: 'split',
            prompt: `Split Part 2 (${t}s – end)`,
            outputUrl: `/api/files/${f2.id}`,
            outputFileId: f2.id,
            createdAt: f2.created_at,
          },
        ],
      });
      return;
    }

    // 2. MERGE or TRANSITION_MERGE (supports Shotstack cloud render + FFmpeg xfade + background music)
    if (operation === 'merge' || operation === 'transition_merge') {
      if (!secondFileId) {
        cleanup();
        res.status(400).json({ error: 'Please select a second video to merge.' });
        return;
      }
      const second = getUserFileBuffer(userId, secondFileId);
      if (!second) {
        cleanup();
        res.status(404).json({ error: 'Second video file not found.' });
        return;
      }
      const music = musicFileId ? getUserFileBuffer(userId, musicFileId) : null;
      const chosenRender: VideoRenderProviderId =
        renderProvider === 'shotstack' || renderProvider === 'ffmpeg' ? renderProvider : 'auto';
      const avail = getProviderAvailability();

      if (chosenRender === 'shotstack') {
        if (!avail.shotstack) {
          cleanup();
          res.status(400).json({ error: 'Shotstack API key (SHOTSTACK_API_KEY) is not configured in Settings > Secrets.' });
          return;
        }
        const url1 = buildPublicTempMediaUrl(req, src.path, src.record.mime_type || 'video/mp4');
        const url2 = buildPublicTempMediaUrl(req, second.path, second.record.mime_type || 'video/mp4');
        if (!url1 || !url2) {
          cleanup();
          res.status(400).json({
            error: 'Shotstack cloud render requires a public HTTPS URL. Switch engine to Auto or FFmpeg when running locally.',
          });
          return;
        }
        const musicPublicUrl = music
          ? buildPublicTempMediaUrl(req, music.path, music.record.mime_type || 'audio/mpeg') || undefined
          : undefined;
        const shotstackTransition =
          transitionType === 'wipeleft'
            ? 'wipeLeft'
            : transitionType === 'slideright'
              ? 'slideRight'
              : 'fade';
        const [dur1, dur2] = await Promise.all([
          getVideoDurationSec(src.path),
          getVideoDurationSec(second.path),
        ]);
        const rendered = await renderVideoWithShotstack({
          clipUrls: [url1, url2],
          clipDurations: [dur1, dur2],
          musicUrl: musicPublicUrl,
          overlayText,
          transition: shotstackTransition,
          resolution: resolution === '1080p' ? '1080' : resolution === '480p' ? 'sd' : 'hd',
          format: fmt === 'webm' ? 'webm' : 'mp4',
        });

        const saved = saveBufferAsUserFile({
          userId,
          buffer: rendered.buffer,
          originalName: `shotstack-render-${Date.now()}.${fmt === 'webm' ? 'webm' : 'mp4'}`,
          mimeType: rendered.mimeType,
          category: 'video',
          metadata: { provider: 'shotstack', operation },
        });
        const historyId = recordMediaHistory({
          userId,
          type: 'video',
          action: operation,
          prompt: `Shotstack Cloud Render: ${src.record.original_name} + ${second.record.original_name}`,
          inputFileId: fileId,
          outputFileId: saved.id,
          extra: { provider: 'shotstack', transitionType },
        });

        cleanup();
        res.json({
          item: {
            id: historyId,
            action: operation,
            prompt: `Shotstack Cloud Render: ${src.record.original_name} + ${second.record.original_name}`,
            inputUrl: `/api/files/${fileId}`,
            outputUrl: `/api/files/${saved.id}`,
            outputFileId: saved.id,
            params: { provider: 'shotstack' },
            createdAt: saved.created_at,
          },
        });
        return;
      }

      const norm1 = makeTmp('mp4');
      const norm2 = makeTmp('mp4');
      const outPath = makeTmp(fmt);

      const [a1, a2, d1] = await Promise.all([
        hasAudioStream(src.path),
        hasAudioStream(second.path),
        getVideoDurationSec(src.path),
      ]);

      const normArgs1 = ['-y', '-i', src.path];
      if (!a1) normArgs1.push('-f', 'lavfi', '-t', String(d1), '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
      normArgs1.push(
        '-vf',
        'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p',
        '-r',
        '30',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-c:a',
        'aac',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-shortest',
        norm1
      );
      await execFileAsync('ffmpeg', normArgs1, { timeout: 120000 });

      const d2 = await getVideoDurationSec(second.path);
      const normArgs2 = ['-y', '-i', second.path];
      if (!a2) normArgs2.push('-f', 'lavfi', '-t', String(d2), '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
      normArgs2.push(
        '-vf',
        'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p',
        '-r',
        '30',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-c:a',
        'aac',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-shortest',
        norm2
      );
      await execFileAsync('ffmpeg', normArgs2, { timeout: 120000 });

      if (operation === 'transition_merge' || music) {
        const transDur = Math.min(0.8, Math.max(0.25, d1 / 3));
        const offset = Math.max(0.2, d1 - transDur);
        const xfadeKind =
          transitionType === 'wipeleft'
            ? 'wipeleft'
            : transitionType === 'slideright'
              ? 'slideright'
              : 'fade';
        const args = ['-y', '-i', norm1, '-i', norm2];
        if (music) args.push('-i', music.path);

        const filterParts = [
          `[0:v][1:v]xfade=transition=${xfadeKind}:duration=${transDur.toFixed(2)}:offset=${offset.toFixed(2)}[vout]`,
          `[0:a][1:a]acrossfade=d=${transDur.toFixed(2)}[a_base]`,
        ];
        if (music) {
          filterParts.push(`[2:a]volume=0.35[m_aud]`, `[a_base][m_aud]amix=inputs=2:duration=first:dropout_transition=2[aout]`);
        }

        args.push(
          '-filter_complex',
          filterParts.join(';'),
          '-map',
          '[vout]',
          '-map',
          music ? '[aout]' : '[a_base]',
          '-c:v',
          fmt === 'webm' ? 'libvpx-vp9' : 'libx264',
          ...(fmt === 'webm' ? ['-b:v', '0', '-crf', '30', '-c:a', 'libopus'] : ['-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac']),
          outPath
        );
        await execFileAsync('ffmpeg', args, { timeout: 180000 });
      } else {
        const listTxt = makeTmp('txt');
        fs.writeFileSync(listTxt, `file '${norm1}'\nfile '${norm2}'\n`);
        await execFileAsync(
          'ffmpeg',
          ['-y', '-f', 'concat', '-safe', '0', '-i', listTxt, '-c', 'copy', outPath],
          { timeout: 120000 }
        );
      }

      const saved = saveBufferAsUserFile({
        userId,
        buffer: fs.readFileSync(outPath),
        originalName: `${operation}-${Date.now()}.${fmt}`,
        mimeType: outMime,
        category: 'video',
        metadata: { provider: 'ffmpeg', operation, transitionType },
      });
      const label =
        operation === 'transition_merge'
          ? `Transition & Music Mix (${transitionType || 'fade'})`
          : `Merged ${src.record.original_name} + ${second.record.original_name}`;
      const historyId = recordMediaHistory({
        userId,
        type: 'video',
        action: operation,
        prompt: label,
        inputFileId: fileId,
        outputFileId: saved.id,
        extra: { provider: 'ffmpeg', transitionType },
      });

      cleanup();
      res.json({
        item: {
          id: historyId,
          action: operation,
          prompt: label,
          inputUrl: `/api/files/${fileId}`,
          outputUrl: `/api/files/${saved.id}`,
          outputFileId: saved.id,
          params: { provider: 'ffmpeg' },
          createdAt: saved.created_at,
        },
      });
      return;
    }

    // 3. Standard single-video editing pipeline (Trim, Crop, Resize, Speed, Text Overlay, Subtitles, Audio/Voiceover, Music, Export)
    const outPath = makeTmp(fmt);
    const args: string[] = ['-y'];

    if (typeof startTime === 'number' && startTime > 0) {
      args.push('-ss', String(startTime));
    }
    args.push('-i', src.path);

    let voiceoverPath: string | null = null;
    if (voiceoverFileId) {
      const vo = getUserFileBuffer(userId, voiceoverFileId);
      if (vo) voiceoverPath = vo.path;
    } else if (musicFileId) {
      const mus = getUserFileBuffer(userId, musicFileId);
      if (mus) voiceoverPath = mus.path;
    } else if (voiceoverText && voiceoverText.trim()) {
      const ai = getGeminiClient();
      const ttsResp = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [{ role: 'user', parts: [{ text: voiceoverText.trim().slice(0, 1500) }] }],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: settings.voice.voiceName || 'Kore' } },
          },
        },
      });
      const wavB64 = ttsResp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (wavB64) {
        const tmpWav = makeTmp('wav');
        fs.writeFileSync(tmpWav, Buffer.from(wavB64, 'base64'));
        voiceoverPath = tmpWav;
      }
    }

    const srcHasAudio = await hasAudioStream(src.path);
    if (voiceoverPath) {
      args.push('-i', voiceoverPath);
    }

    if (typeof endTime === 'number' && endTime > (startTime || 0)) {
      const duration = endTime - (startTime || 0);
      args.push('-t', String(duration));
    }

    const vFilters: string[] = [];

    if (cropW && cropH && cropW > 0 && cropH > 0) {
      const cx = Math.max(0, Math.round(cropX || 0));
      const cy = Math.max(0, Math.round(cropY || 0));
      vFilters.push(`crop=${Math.round(cropW)}:${Math.round(cropH)}:${cx}:${cy}`);
    }

    const resMap: Record<string, string> = {
      '480p': 'scale=-2:480',
      '720p': 'scale=-2:720',
      '1080p': 'scale=-2:1080',
      '9:16': 'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2',
      '1:1': 'scale=720:720:force_original_aspect_ratio=decrease,pad=720:720:(ow-iw)/2:(oh-ih)/2',
    };
    if (resolution && resMap[resolution]) {
      vFilters.push(resMap[resolution]);
    } else {
      // Ensure even dimensions for x264
      vFilters.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');
    }

    const spd = typeof speed === 'number' && speed >= 0.5 && speed <= 2.0 ? speed : 1.0;
    if (spd !== 1.0) {
      vFilters.push(`setpts=${(1 / spd).toFixed(4)}*PTS`);
    }

    if (overlayText && overlayText.trim()) {
      const escaped = overlayText
        .trim()
        .replace(/\\/g, '\\\\')
        .replace(/:/g, '\\:')
        .replace(/'/g, "\\'");
      const yExpr =
        overlayPosition === 'top'
          ? '36'
          : overlayPosition === 'center'
            ? '(h-text_h)/2'
            : 'h-th-40';
      const safeColor = /^#[0-9a-fA-F]{6}$/.test(overlayColor || '') ? overlayColor : 'white';
      vFilters.push(
        `drawtext=fontfile=${DEJAVU_FONT}:text='${escaped}':fontcolor=${safeColor}:fontsize=32:box=1:boxcolor=black@0.48:boxborderw=10:x=(w-text_w)/2:y=${yExpr}`
      );
    }

    if (subtitlesSrt && subtitlesSrt.trim()) {
      const srtFile = makeTmp('srt');
      fs.writeFileSync(srtFile, subtitlesSrt.trim(), 'utf8');
      const escapedSrt = srtFile.replace(/:/g, '\\:').replace(/'/g, "\\'");
      vFilters.push(`subtitles='${escapedSrt}'`);
    }

    if (vFilters.length > 0) {
      args.push('-vf', vFilters.join(','));
    }

    // Audio routing (safely handles videos without an audio track)
    if (voiceoverPath) {
      if (muteOriginal || !srcHasAudio) {
        args.push('-map', '0:v:0', '-map', '1:a:0', '-shortest');
      } else {
        const vol = typeof originalVolume === 'number' ? Math.max(0, Math.min(2, originalVolume)) : 0.6;
        args.push(
          '-filter_complex',
          `[0:a]volume=${vol}[a0];[a0][1:a]amix=inputs=2:duration=first:dropout_transition=2[aout]`,
          '-map',
          '0:v:0',
          '-map',
          '[aout]'
        );
      }
    } else if (muteOriginal) {
      args.push('-an');
    } else if (srcHasAudio) {
      const aFilters: string[] = [];
      if (spd !== 1.0) {
        aFilters.push(`atempo=${spd.toFixed(2)}`);
      }
      if (typeof originalVolume === 'number' && originalVolume !== 1) {
        aFilters.push(`volume=${Math.max(0, Math.min(2, originalVolume)).toFixed(2)}`);
      }
      if (aFilters.length > 0) {
        args.push('-af', aFilters.join(','));
      }
    }

    if (fmt === 'webm') {
      args.push('-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', '-c:a', 'libopus');
    } else {
      args.push('-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac');
    }

    args.push(outPath);

    await execFileAsync('ffmpeg', args, { timeout: 180000 });

    const outBuffer = fs.readFileSync(outPath);
    const saved = saveBufferAsUserFile({
      userId,
      buffer: outBuffer,
      originalName: `sweetex-${operation || 'edit'}-${Date.now()}.${fmt}`,
      mimeType: outMime,
      category: 'video',
      metadata: { operation: operation || 'edit', sourceFileId: fileId, format: fmt },
    });

    const summaryLabel = `${operation || 'Video edit'} (${fmt.toUpperCase()})`;
    const historyId = recordMediaHistory({
      userId,
      type: 'video',
      action: operation || 'edit',
      prompt: summaryLabel,
      inputFileId: fileId,
      outputFileId: saved.id,
    });

    cleanup();
    res.json({
      item: {
        id: historyId,
        action: operation || 'edit',
        prompt: summaryLabel,
        inputUrl: `/api/files/${fileId}`,
        outputUrl: `/api/files/${saved.id}`,
        inputFileId: fileId,
        outputFileId: saved.id,
        createdAt: saved.created_at,
      },
    });
  } catch (err) {
    cleanup();
    const formatted = formatGeminiError(err);
    res.status(formatted.status === 500 ? 500 : formatted.status).json({
      error: `Video processing failed: ${formatted.message}`,
    });
  }
});
