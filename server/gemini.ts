import { GoogleGenAI } from '@google/genai';

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export const ALLOWED_CHAT_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-carbon',
] as const;

export function sanitizeChatModel(model?: string): string {
  if (model && (ALLOWED_CHAT_MODELS as readonly string[]).includes(model)) {
    return model;
  }
  return 'gemini-3.1-flash-lite';
}

function extractErrorString(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    if (typeof obj.message === 'string' && obj.message) return obj.message;
    if (obj.error) return extractErrorString(obj.error);
    if (typeof obj.reason === 'string' && obj.reason) return obj.reason;
    try {
      return JSON.stringify(obj);
    } catch {
      return 'Unknown error';
    }
  }
  return String(err);
}

function extractReadableErrorMessage(raw: string): string {
  let msg = raw;
  for (let i = 0; i < 3; i++) {
    try {
      const parsed = JSON.parse(msg) as { error?: { message?: string } | string; message?: string };
      if (typeof parsed?.error === 'string') {
        msg = parsed.error;
        continue;
      }
      if (parsed?.error && typeof parsed.error === 'object' && typeof parsed.error.message === 'string') {
        msg = parsed.error.message;
        continue;
      }
      if (typeof parsed?.message === 'string') {
        msg = parsed.message;
        continue;
      }
    } catch {
      break;
    }
    break;
  }
  return msg;
}

export function isTransientError(err: unknown): boolean {
  const raw = extractErrorString(err);
  const lower = raw.toLowerCase();
  return (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('500') ||
    lower.includes('internal')
  );
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = extractErrorString(err);
  const readable = extractReadableErrorMessage(raw);
  const lower = raw.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('403')
  ) {
    return {
      status: 403,
      message: 'Mafia AI সার্ভার অনুমতি যাচাই করা যায়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'সার্ভার সংযোগ বা এপিআই কোটা সীমা অতিক্রম করেছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: 'নির্বাচিত Mafia AI ইঞ্জিনটি এই মুহূর্তে পাওয়া যাচ্ছে না। অনুগ্রহ করে অন্য একটি মোড বেছে নিন।',
    };
  }
  if (isTransientError(err)) {
    return {
      status: 503,
      message: 'Mafia AI সার্ভারে এখন প্রচুর চাপ রয়েছে। কয়েক সেকেন্ড পর আবার চেষ্টা করুন।',
    };
  }
  return {
    status: 500,
    message: readable || 'Mafia AI সার্ভারে সাময়িক সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।',
  };
}
