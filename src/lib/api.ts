import type { UserSettings } from '../types';

let memoryAuthToken: string | null = null;

export function setMemoryAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getMemoryAuthToken(): string | null {
  return memoryAuthToken;
}

export class UnauthorizedError extends Error {
  constructor(message = 'Authentication required. Please sign in to continue.') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'SWEETEX');
  if (memoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (res.status === 401) {
    const message =
      (typeof data.error === 'string' && data.error) ||
      'Authentication required. Please sign in to continue.';
    throw new UnauthorizedError(message);
  }

  if (!res.ok) {
    const message =
      (typeof data.error === 'string' && data.error) ||
      `Request failed (${res.status})`;
    throw new Error(message);
  }

  return data as T;
}

export async function uploadFile(
  file: File,
  category?: string
): Promise<{
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  url: string;
}> {
  const form = new FormData();
  form.append('file', file);
  if (category) form.append('category', category);

  const res = await apiFetch<{
    file: {
      id: string;
      name: string;
      mimeType: string;
      sizeBytes: number;
      category: string;
      url: string;
    };
  }>('/api/files/upload', {
    method: 'POST',
    body: form,
  });

  return res.file;
}

export function formatUserTimestamp(iso: string, settings?: UserSettings | null): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';

  const tz = settings?.general.timeZone || undefined;
  const fmt = settings?.general.dateFormat || 'relative';

  if (fmt === 'relative') {
    const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return d.toLocaleDateString(undefined, { timeZone: tz, month: 'short', day: 'numeric' });
  }

  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
    const y = get('year');
    const m = get('month');
    const day = get('day');
    const time = `${get('hour')}:${get('minute')}`;

    if (fmt === 'DD/MM/YYYY') return `${day}/${m}/${y} ${time}`;
    if (fmt === 'MM/DD/YYYY') return `${m}/${day}/${y} ${time}`;
    return `${y}-${m}-${day} ${time}`;
  } catch {
    return d.toLocaleString();
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function downloadAuthedFile(url: string, fallbackName = 'download'): Promise<void> {
  const headers = new Headers({ 'X-Requested-With': 'SWEETEX' });
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  const res = await fetch(url, {
    headers,
    credentials: 'include',
  });
  if (res.status === 401) {
    throw new UnauthorizedError('Authentication required. Please sign in to continue.');
  }
  if (!res.ok) {
    throw new Error(`Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = /filename\*?=(?:UTF-8''|")?([^";\n]+)"?/i.exec(disposition);
  const filename = match?.[1] ? decodeURIComponent(match[1]) : fallbackName;

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}
