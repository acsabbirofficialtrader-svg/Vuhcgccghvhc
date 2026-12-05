import crypto from 'node:crypto';
import net from 'node:net';

export type ImageProviderId = 'auto' | 'gemini' | 'bfl' | 'fal' | 'replicate' | 'openai';
export type VideoGenProviderId = 'auto' | 'gemini' | 'runway' | 'luma';
export type VideoRenderProviderId = 'auto' | 'ffmpeg' | 'shotstack';
export type SpeechProviderId = 'auto' | 'gemini' | 'elevenlabs' | 'sarvam' | 'openai';

export function getProviderAvailability() {
  return {
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    bfl: Boolean(process.env.BFL_API_KEY?.trim()),
    openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
    replicate: Boolean(process.env.REPLICATE_API_TOKEN?.trim()),
    fal: Boolean(process.env.FAL_KEY?.trim()),
    runway: Boolean(process.env.RUNWAY_API_KEY?.trim()),
    luma: Boolean(process.env.LUMA_API_KEY?.trim()),
    shotstack: Boolean(process.env.SHOTSTACK_API_KEY?.trim()),
    elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
    sarvam: Boolean(process.env.SARVAM_API_KEY?.trim()),
    ffmpeg: true,
  };
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipVer = net.isIP(lower);
  if (ipVer === 4) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
  }
  if (ipVer === 6 && (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd'))) {
    return true;
  }
  return false;
}

export async function safeFetchExternalMedia(urlStr: string, timeoutMs = 60000): Promise<{ buffer: Buffer; mimeType: string }> {
  const parsed = new URL(urlStr);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Unsupported media download protocol.');
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error('Blocked download from restricted network address.');
  }
  const res = await fetch(parsed.toString(), { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) {
    throw new Error(`Media download failed (${res.status}).`);
  }
  const mimeType = res.headers.get('content-type')?.split(';')[0]?.trim() || 'application/octet-stream';
  const buffer = Buffer.from(await res.arrayBuffer());
  return { buffer, mimeType };
}

function ratioToDimensions(aspectRatio: string): { width: number; height: number } {
  switch (aspectRatio) {
    case '16:9':
      return { width: 1344, height: 768 };
    case '9:16':
      return { width: 768, height: 1344 };
    case '4:3':
      return { width: 1152, height: 896 };
    case '3:4':
      return { width: 896, height: 1152 };
    default:
      return { width: 1024, height: 1024 };
  }
}

/* ==================== IMAGE PROVIDERS ==================== */

export async function generateImageWithBfl(params: {
  prompt: string;
  aspectRatio: string;
  inputImageBase64?: string;
}): Promise<{ buffer: Buffer; mimeType: string; provider: 'bfl' }> {
  const apiKey = process.env.BFL_API_KEY?.trim();
  if (!apiKey) throw new Error('BFL_API_KEY is not configured.');

  const { width, height } = ratioToDimensions(params.aspectRatio);
  const endpoint = params.inputImageBase64
    ? 'https://api.bfl.ai/v1/flux-kontext-pro'
    : 'https://api.bfl.ai/v1/flux-pro-1.1';

  const body: Record<string, unknown> = {
    prompt: params.prompt,
    width,
    height,
    output_format: 'png',
  };
  if (params.inputImageBase64) {
    body.input_image = params.inputImageBase64;
  }

  const createRes = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-key': apiKey,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!createRes.ok) {
    const text = await createRes.text().catch(() => '');
    throw new Error(`BFL API error (${createRes.status}): ${text.slice(0, 180)}`);
  }
  const job = (await createRes.json()) as { id?: string; polling_url?: string };
  const pollUrl = job.polling_url || `https://api.bfl.ai/v1/get_result?id=${encodeURIComponent(job.id || '')}`;

  for (let i = 0; i < 45; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const pollRes = await fetch(pollUrl, {
      headers: { 'x-key': apiKey },
      signal: AbortSignal.timeout(15000),
    });
    if (!pollRes.ok) continue;
    const data = (await pollRes.json()) as {
      status?: string;
      result?: { sample?: string };
      error?: string;
    };
    if (data.status === 'Ready' && data.result?.sample) {
      const media = await safeFetchExternalMedia(data.result.sample);
      return { buffer: media.buffer, mimeType: media.mimeType || 'image/png', provider: 'bfl' };
    }
    if (data.status === 'Error' || data.status === 'Failed') {
      throw new Error(data.error || 'BFL generation failed.');
    }
  }
  throw new Error('BFL generation timed out.');
}

export async function generateImageWithFal(params: {
  prompt: string;
  action?: string;
  aspectRatio: string;
  inputImageDataUrl?: string;
}): Promise<{ buffer: Buffer; mimeType: string; provider: 'fal' }> {
  const apiKey = process.env.FAL_KEY?.trim();
  if (!apiKey) throw new Error('FAL_KEY is not configured.');

  let endpoint = 'https://fal.run/fal-ai/flux/schnell';
  const payload: Record<string, unknown> = { prompt: params.prompt };

  if (params.action === 'bg_remove' && params.inputImageDataUrl) {
    endpoint = 'https://fal.run/fal-ai/birefnet';
    payload.image_url = params.inputImageDataUrl;
    delete payload.prompt;
  } else if (params.action === 'upscale' && params.inputImageDataUrl) {
    endpoint = 'https://fal.run/fal-ai/clarity-upscaler';
    payload.image_url = params.inputImageDataUrl;
    payload.upscale_factor = 2;
    payload.prompt = params.prompt || 'sharp high resolution photo detail';
  } else if (params.inputImageDataUrl) {
    endpoint = 'https://fal.run/fal-ai/flux/dev/image-to-image';
    payload.image_url = params.inputImageDataUrl;
    payload.strength = 0.72;
  } else {
    const dims = ratioToDimensions(params.aspectRatio);
    payload.image_size = { width: dims.width, height: dims.height };
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Key ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Fal API error (${res.status}): ${text.slice(0, 180)}`);
  }
  const data = (await res.json()) as {
    image?: { url?: string };
    images?: Array<{ url?: string }>;
  };
  const outUrl = data.image?.url || data.images?.[0]?.url;
  if (!outUrl) throw new Error('Fal did not return an image URL.');
  const media = await safeFetchExternalMedia(outUrl);
  return { buffer: media.buffer, mimeType: media.mimeType || 'image/png', provider: 'fal' };
}

export async function generateImageWithOpenAI(params: {
  prompt: string;
  aspectRatio: string;
  inputImageBuffer?: Buffer;
  inputMime?: string;
}): Promise<{ buffer: Buffer; mimeType: string; provider: 'openai' }> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured.');

  const size =
    params.aspectRatio === '16:9' || params.aspectRatio === '4:3'
      ? '1536x1024'
      : params.aspectRatio === '9:16' || params.aspectRatio === '3:4'
        ? '1024x1536'
        : '1024x1024';

  let res: Response;
  if (params.inputImageBuffer) {
    const form = new FormData();
    form.append('model', 'gpt-image-1');
    form.append('prompt', params.prompt);
    form.append('size', size);
    form.append(
      'image',
      new Blob([new Uint8Array(params.inputImageBuffer)], { type: params.inputMime || 'image/png' }),
      'source.png'
    );
    res = await fetch('https://api.openai.com/v1/images/edits', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(90000),
    });
  } else {
    res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-image-1',
        prompt: params.prompt,
        size,
        n: 1,
      }),
      signal: AbortSignal.timeout(90000),
    });
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`OpenAI Image API error (${res.status}): ${text.slice(0, 180)}`);
  }

  const data = (await res.json()) as {
    data?: Array<{ b64_json?: string; url?: string }>;
  };
  const item = data.data?.[0];
  if (item?.b64_json) {
    return { buffer: Buffer.from(item.b64_json, 'base64'), mimeType: 'image/png', provider: 'openai' };
  }
  if (item?.url) {
    const media = await safeFetchExternalMedia(item.url);
    return { buffer: media.buffer, mimeType: media.mimeType || 'image/png', provider: 'openai' };
  }
  throw new Error('OpenAI Image API returned empty result.');
}

export async function generateImageWithReplicate(params: {
  prompt: string;
  action?: string;
  aspectRatio: string;
  inputImageDataUrl?: string;
}): Promise<{ buffer: Buffer; mimeType: string; provider: 'replicate' }> {
  const token = process.env.REPLICATE_API_TOKEN?.trim();
  if (!token) throw new Error('REPLICATE_API_TOKEN is not configured.');

  const modelEndpoint =
    params.action === 'upscale' && params.inputImageDataUrl
      ? 'https://api.replicate.com/v1/models/nightmareai/real-esrgan/predictions'
      : params.action === 'bg_remove' && params.inputImageDataUrl
        ? 'https://api.replicate.com/v1/models/cjwbw/rembg/predictions'
        : 'https://api.replicate.com/v1/models/black-forest-labs/flux-1.1-pro/predictions';

  const inputPayload =
    params.action === 'upscale' && params.inputImageDataUrl
      ? { image: params.inputImageDataUrl, scale: 2, face_enhance: true }
      : params.action === 'bg_remove' && params.inputImageDataUrl
        ? { image: params.inputImageDataUrl }
        : {
            prompt: params.prompt,
            aspect_ratio: params.aspectRatio || '1:1',
            output_format: 'png',
            ...(params.inputImageDataUrl ? { image_prompt: params.inputImageDataUrl } : {}),
          };

  const createRes = await fetch(modelEndpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'wait=30',
    },
    body: JSON.stringify({ input: inputPayload }),
    signal: AbortSignal.timeout(45000),
  });
  if (!createRes.ok) {
    const text = await createRes.text().catch(() => '');
    throw new Error(`Replicate error (${createRes.status}): ${text.slice(0, 180)}`);
  }

  let pred = (await createRes.json()) as {
    id?: string;
    status?: string;
    output?: string | string[];
    error?: string;
    urls?: { get?: string };
  };

  for (let i = 0; i < 35 && pred.status !== 'succeeded' && pred.status !== 'failed'; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const pollUrl = pred.urls?.get || `https://api.replicate.com/v1/predictions/${pred.id}`;
    const pollRes = await fetch(pollUrl, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
    });
    if (pollRes.ok) {
      pred = (await pollRes.json()) as typeof pred;
    }
  }

  if (pred.status !== 'succeeded') {
    throw new Error(pred.error || 'Replicate prediction failed.');
  }
  const outUrl = Array.isArray(pred.output) ? pred.output[0] : pred.output;
  if (!outUrl || typeof outUrl !== 'string') {
    throw new Error('Replicate returned no image output.');
  }
  const media = await safeFetchExternalMedia(outUrl);
  return { buffer: media.buffer, mimeType: media.mimeType || 'image/png', provider: 'replicate' };
}

/* ==================== VIDEO GENERATION PROVIDERS ==================== */

export async function generateVideoWithRunway(params: {
  prompt: string;
  aspectRatio: '16:9' | '9:16';
  durationSec: number;
  imageDataUrl?: string;
}): Promise<{ buffer: Buffer; mimeType: string; provider: 'runway' }> {
  const apiKey = process.env.RUNWAY_API_KEY?.trim();
  if (!apiKey) throw new Error('RUNWAY_API_KEY is not configured.');

  const ratio = params.aspectRatio === '9:16' ? '720:1280' : '1280:720';
  const duration = params.durationSec >= 8 ? 10 : 5;
  const endpoint = params.imageDataUrl
    ? 'https://api.dev.runwayml.com/v1/image_to_video'
    : 'https://api.dev.runwayml.com/v1/text_to_video';

  const submitRunway = async (modelId: string) => {
    const body: Record<string, unknown> = {
      model: modelId,
      promptText: params.prompt,
      ratio,
      duration,
    };
    if (params.imageDataUrl) {
      body.promptImage = params.imageDataUrl;
    }
    return fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Runway-Version': '2024-11-06',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
  };

  let createRes = await submitRunway(params.imageDataUrl ? 'gen4_turbo' : 'veo3');
  if (!createRes.ok && !params.imageDataUrl && createRes.status === 400) {
    createRes = await submitRunway('gen3a_turbo');
  }
  if (!createRes.ok) {
    const text = await createRes.text().catch(() => '');
    throw new Error(`Runway API error (${createRes.status}): ${text.slice(0, 180)}`);
  }

  const task = (await createRes.json()) as { id?: string };
  if (!task.id) throw new Error('Runway task ID missing.');

  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const pollRes = await fetch(`https://api.dev.runwayml.com/v1/tasks/${encodeURIComponent(task.id)}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'X-Runway-Version': '2024-11-06',
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!pollRes.ok) continue;
    const statusData = (await pollRes.json()) as {
      status?: string;
      output?: string[];
      failure?: string;
    };
    if (statusData.status === 'SUCCEEDED' && statusData.output?.[0]) {
      const media = await safeFetchExternalMedia(statusData.output[0], 90000);
      return { buffer: media.buffer, mimeType: 'video/mp4', provider: 'runway' };
    }
    if (statusData.status === 'FAILED' || statusData.status === 'CANCELLED') {
      throw new Error(statusData.failure || 'Runway generation failed.');
    }
  }
  throw new Error('Runway generation timed out.');
}

export async function generateVideoWithLuma(params: {
  prompt: string;
  aspectRatio: '16:9' | '9:16';
  imagePublicUrl?: string;
}): Promise<{ buffer: Buffer; mimeType: string; provider: 'luma' }> {
  const apiKey = process.env.LUMA_API_KEY?.trim();
  if (!apiKey) throw new Error('LUMA_API_KEY is not configured.');

  const body: Record<string, unknown> = {
    model: 'ray-2',
    prompt: params.prompt,
    aspect_ratio: params.aspectRatio,
  };
  if (params.imagePublicUrl) {
    body.keyframes = { frame0: { type: 'image', url: params.imagePublicUrl } };
  }

  const createRes = await fetch('https://api.lumalabs.ai/dream-machine/v1/generations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!createRes.ok) {
    const text = await createRes.text().catch(() => '');
    throw new Error(`Luma API error (${createRes.status}): ${text.slice(0, 180)}`);
  }

  const gen = (await createRes.json()) as { id?: string };
  if (!gen.id) throw new Error('Luma generation ID missing.');

  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const pollRes = await fetch(
      `https://api.lumalabs.ai/dream-machine/v1/generations/${encodeURIComponent(gen.id)}`,
      {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(15000),
      }
    );
    if (!pollRes.ok) continue;
    const statusData = (await pollRes.json()) as {
      state?: string;
      assets?: { video?: string };
      failure_reason?: string;
    };
    if (statusData.state === 'completed' && statusData.assets?.video) {
      const media = await safeFetchExternalMedia(statusData.assets.video, 90000);
      return { buffer: media.buffer, mimeType: 'video/mp4', provider: 'luma' };
    }
    if (statusData.state === 'failed') {
      throw new Error(statusData.failure_reason || 'Luma generation failed.');
    }
  }
  throw new Error('Luma generation timed out.');
}

/* ==================== SHOTSTACK CLOUD VIDEO RENDER ==================== */

// Signed ephemeral media tokens so Shotstack cloud renderer can fetch clips over HTTPS securely without exposing auth cookies
const tempPublicMediaMap = new Map<string, { filePath: string; mimeType: string; expiresAt: number }>();

export function registerTempMediaToken(filePath: string, mimeType: string): string {
  const token = crypto.randomBytes(20).toString('hex');
  tempPublicMediaMap.set(token, {
    filePath,
    mimeType,
    expiresAt: Date.now() + 10 * 60 * 1000,
  });
  // Purge expired entries lazily
  const now = Date.now();
  for (const [k, v] of tempPublicMediaMap.entries()) {
    if (v.expiresAt < now) tempPublicMediaMap.delete(k);
  }
  return token;
}

export function resolveTempMediaToken(token: string) {
  const entry = tempPublicMediaMap.get(token);
  if (!entry || entry.expiresAt < Date.now()) {
    tempPublicMediaMap.delete(token);
    return null;
  }
  return entry;
}

export async function renderVideoWithShotstack(params: {
  clipUrls: string[];
  clipDurations?: number[];
  musicUrl?: string;
  overlayText?: string;
  transition?: 'fade' | 'wipeLeft' | 'slideright' | 'slideRight';
  resolution?: 'sd' | 'hd' | '1080';
  format?: 'mp4' | 'webm';
}): Promise<{ buffer: Buffer; mimeType: string; provider: 'shotstack' }> {
  const apiKey = process.env.SHOTSTACK_API_KEY?.trim();
  if (!apiKey) throw new Error('SHOTSTACK_API_KEY is not configured.');

  const tracks: Array<{ clips: Array<Record<string, unknown>> }> = [];

  if (params.overlayText?.trim()) {
    tracks.push({
      clips: [
        {
          asset: {
            type: 'title',
            text: params.overlayText.trim(),
            style: 'minimal',
            size: 'medium',
          },
          start: 0.3,
          length: 4,
          transition: { in: 'fade', out: 'fade' },
        },
      ],
    });
  }

  const normalizedTrans =
    params.transition === 'wipeLeft'
      ? 'wipeLeft'
      : params.transition === 'slideRight' || params.transition === 'slideright'
        ? 'slideRight'
        : 'fade';

  let cursor = 0;
  const videoClips = params.clipUrls.map((url, idx) => {
    const dur = Math.max(1.5, Math.min(25, params.clipDurations?.[idx] || 5));
    const overlap = idx < params.clipUrls.length - 1 ? Math.min(0.6, dur * 0.25) : 0;
    const clip: Record<string, unknown> = {
      asset: { type: 'video', src: url },
      start: cursor,
      length: dur,
      ...(idx > 0 ? { transition: { in: normalizedTrans } } : {}),
    };
    cursor += Math.max(1, dur - overlap);
    return clip;
  });
  tracks.push({ clips: videoClips });

  if (params.musicUrl) {
    tracks.push({
      clips: [
        {
          asset: { type: 'audio', src: params.musicUrl, effect: 'fadeOut', volume: 0.55 },
          start: 0,
          length: Math.max(4, cursor),
        },
      ],
    });
  }

  const payloadStr = JSON.stringify({
    timeline: { background: '#000000', tracks },
    output: {
      format: params.format === 'webm' ? 'webm' : 'mp4',
      resolution: params.resolution || 'hd',
    },
  });

  // Try production v1 first, then automatically fall back to stage/sandbox if key is stage-scoped
  let baseEndpoint = 'https://api.shotstack.io/edit/v1/render';
  let renderRes = await fetch(baseEndpoint, {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
    body: payloadStr,
    signal: AbortSignal.timeout(30000),
  });
  if (renderRes.status === 401 || renderRes.status === 403) {
    baseEndpoint = 'https://api.shotstack.io/edit/stage/render';
    renderRes = await fetch(baseEndpoint, {
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
      body: payloadStr,
      signal: AbortSignal.timeout(30000),
    });
  }

  if (!renderRes.ok) {
    const text = await renderRes.text().catch(() => '');
    throw new Error(`Shotstack render error (${renderRes.status}): ${text.slice(0, 180)}`);
  }

  const job = (await renderRes.json()) as { response?: { id?: string } };
  const renderId = job.response?.id;
  if (!renderId) throw new Error('Shotstack render ID missing.');

  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    const pollRes = await fetch(`${baseEndpoint}/${encodeURIComponent(renderId)}`, {
      headers: { 'x-api-key': apiKey },
      signal: AbortSignal.timeout(15000),
    });
    if (!pollRes.ok) continue;
    const statusData = (await pollRes.json()) as {
      response?: { status?: string; url?: string; error?: string };
    };
    if (statusData.response?.status === 'done' && statusData.response.url) {
      const media = await safeFetchExternalMedia(statusData.response.url, 90000);
      return { buffer: media.buffer, mimeType: 'video/mp4', provider: 'shotstack' };
    }
    if (statusData.response?.status === 'failed') {
      throw new Error(statusData.response.error || 'Shotstack render failed.');
    }
  }
  throw new Error('Shotstack render timed out.');
}

/* ==================== VOICE / TTS / STT PROVIDERS ==================== */

export async function synthesizeWithElevenLabs(text: string): Promise<{ audioBase64: string; mimeType: string }> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) throw new Error('ELEVENLABS_API_KEY is not configured.');

  const voiceId = '21m00Tcm4TlvDq8ikWAM'; // Rachel multilingual
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text: text.slice(0, 3000),
      model_id: 'eleven_multilingual_v2',
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`ElevenLabs error (${res.status}): ${t.slice(0, 180)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { audioBase64: buf.toString('base64'), mimeType: 'audio/mpeg' };
}

export async function synthesizeWithSarvam(
  text: string,
  languageCode = 'bn-IN'
): Promise<{ audioBase64: string; mimeType: string }> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) throw new Error('SARVAM_API_KEY is not configured.');

  const res = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: {
      'api-subscription-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      inputs: [text.slice(0, 1400)],
      target_language_code: languageCode,
      speaker: 'anushka',
      model: 'bulbul:v2',
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`Sarvam TTS error (${res.status}): ${t.slice(0, 180)}`);
  }
  const data = (await res.json()) as { audios?: string[] };
  if (!data.audios?.[0]) throw new Error('Sarvam returned empty audio.');
  return { audioBase64: data.audios[0], mimeType: 'audio/wav' };
}

export async function synthesizeWithOpenAI(text: string): Promise<{ audioBase64: string; mimeType: string }> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured.');

  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini-tts',
      voice: 'alloy',
      input: text.slice(0, 3500),
      response_format: 'mp3',
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`OpenAI TTS error (${res.status}): ${t.slice(0, 180)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { audioBase64: buf.toString('base64'), mimeType: 'audio/mpeg' };
}

function audioExtFromMime(mimeType: string): string {
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a') || lower.includes('aac')) return 'm4a';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('ogg')) return 'ogg';
  return 'webm';
}

export async function transcribeWithSarvam(audioBase64: string, mimeType: string): Promise<string> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) throw new Error('SARVAM_API_KEY is not configured.');

  const ext = audioExtFromMime(mimeType);
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(Buffer.from(audioBase64, 'base64'))], { type: mimeType || 'audio/webm' }),
    `speech.${ext}`
  );
  form.append('model', 'saarika:v2');

  const res = await fetch('https://api.sarvam.ai/speech-to-text', {
    method: 'POST',
    headers: { 'api-subscription-key': apiKey },
    body: form,
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`Sarvam STT error (${res.status}): ${t.slice(0, 180)}`);
  }
  const data = (await res.json()) as { transcript?: string };
  return (data.transcript || '').trim();
}

export async function transcribeWithOpenAI(audioBase64: string, mimeType: string): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured.');

  const ext = audioExtFromMime(mimeType);
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(Buffer.from(audioBase64, 'base64'))], { type: mimeType || 'audio/webm' }),
    `speech.${ext}`
  );
  form.append('model', 'whisper-1');

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`OpenAI Whisper error (${res.status}): ${t.slice(0, 180)}`);
  }
  const data = (await res.json()) as { text?: string };
  return (data.text || '').trim();
}

export async function generateBuilderJsonWithOpenAI(params: {
  systemPrompt: string;
  userPrompt: string;
}): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured.');

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: `${params.systemPrompt}\nReturn ONLY valid JSON matching the requested schema.` },
        { role: 'user', content: params.userPrompt },
      ],
      temperature: 0.4,
    }),
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`OpenAI Builder error (${res.status}): ${t.slice(0, 180)}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error('OpenAI returned empty JSON response.');
  return content;
}
