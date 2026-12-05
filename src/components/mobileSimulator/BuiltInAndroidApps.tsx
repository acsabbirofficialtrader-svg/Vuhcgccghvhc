import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BatteryCharging,
  Bell,
  Bookmark,
  Calendar as CalendarIcon,
  Camera,
  Check,
  ChevronRight,
  Clock as ClockIcon,
  Compass,
  Delete,
  FileText,
  Folder,
  Globe,
  Grid3x3,
  HardDrive,
  Heart,
  Home,
  Image as ImageIcon,
  Info,
  Languages,
  Layers,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  Minus,
  Moon,
  Navigation,
  Palette,
  Pause,
  Phone,
  PhoneCall,
  PhoneOff,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings as SettingsIcon,
  Shield,
  Smartphone,
  Speaker,
  Star,
  ThumbsUp,
  Trash2,
  UserPlus,
  Volume2,
  VolumeX,
  Wifi,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { requestCameraStream } from '../../lib/mediaDevices';
import type { BuilderProject } from '../../types';
import { AndroidAppIcon, GeneratedAppBadge } from './androidIcons';
import type {
  AndroidSimulatorState,
  BuiltinAppId,
  InstalledGeneratedApp,
  SimContact,
  SimEmail,
  SimFileItem,
  SimPhoto,
  SimSettings,
  WallpaperPresetId,
} from './androidTypes';
import { WALLPAPER_PRESETS } from './useAndroidSimulatorState';

export interface BuiltInAppHostProps {
  appId: BuiltinAppId;
  state: AndroidSimulatorState;
  setState: React.Dispatch<React.SetStateAction<AndroidSimulatorState>>;
  updateSettings: (patch: Partial<SimSettings>) => void;
  setWallpaper: (wp: WallpaperPresetId) => void;
  openBuiltinApp: (id: BuiltinAppId) => void;
  openGeneratedApp: (app: InstalledGeneratedApp) => void;
  installProjectApp: (project: BuilderProject, autoOpen?: boolean) => InstalledGeneratedApp;
  uninstallApp: (appId: string) => void;
  clearAppStorage: (appId: string) => void;
  clearNotifications: () => void;
  saveCapturedPhoto: (dataUrl: string, title?: string) => void;
  deletePhoto: (id: string) => void;
  deleteFile: (id: string) => void;
  resetAllSimulatorData: () => void;
  activeProject: BuilderProject | null;
  activeProjectPreviewHtml: string;
  registerBackHandler: (fn: (() => boolean) | null) => void;
  pendingDialTarget?: { name: string; phone: string } | null;
  onConsumeDialTarget?: () => void;
  pendingSmsTarget?: { name: string; phone: string } | null;
  onConsumeSmsTarget?: () => void;
  onCallContact?: (name: string, phone: string) => void;
  onMessageContact?: (name: string, phone: string) => void;
}

const DTMF_FREQS: Record<string, [number, number]> = {
  '1': [697, 1209],
  '2': [697, 1336],
  '3': [697, 1477],
  '4': [770, 1209],
  '5': [770, 1336],
  '6': [770, 1477],
  '7': [852, 1209],
  '8': [852, 1336],
  '9': [852, 1477],
  '*': [941, 1209],
  '0': [941, 1336],
  '#': [941, 1477],
};

function playDtmfTone(digit: string, soundEnabled: boolean) {
  if (!soundEnabled) return;
  const pair = DTMF_FREQS[digit];
  if (!pair) return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.11);
    gain.connect(ctx.destination);

    pair.forEach((freq) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      osc.connect(gain);
      osc.start();
      osc.stop(ctx.currentTime + 0.11);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 150);
  } catch {
    // Ignore audio context restriction on headless/muted environments
  }
}

// Safe mathematical expression evaluator (no eval/Function)
function evaluateMathExpression(expr: string): string {
  const clean = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  if (!clean || !/^[0-9+\-*/().%]+$/.test(clean)) return 'Error';
  try {
    const tokens: string[] = [];
    let numBuf = '';
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if ((ch >= '0' && ch <= '9') || ch === '.') {
        numBuf += ch;
      } else {
        if (numBuf) {
          tokens.push(numBuf);
          numBuf = '';
        }
        if (ch === '-' && (tokens.length === 0 || '+-*/('.includes(tokens[tokens.length - 1]))) {
          numBuf = '-';
        } else {
          tokens.push(ch);
        }
      }
    }
    if (numBuf) tokens.push(numBuf);

    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    const parseFactor = (): number => {
      const t = peek();
      if (t === '(') {
        consume();
        const val = parseExpr();
        if (peek() === ')') consume();
        return val;
      }
      if (!t) throw new Error('Invalid');
      consume();
      const n = parseFloat(t);
      if (Number.isNaN(n)) throw new Error('Invalid');
      return n;
    };

    const parseTerm = (): number => {
      let left = parseFactor();
      while (peek() === '*' || peek() === '/' || peek() === '%') {
        const op = consume();
        const right = parseFactor();
        if (op === '*') left *= right;
        else if (op === '/') {
          if (right === 0) throw new Error('Div0');
          left /= right;
        } else left %= right;
      }
      return left;
    };

    const parseExpr = (): number => {
      let left = parseTerm();
      while (peek() === '+' || peek() === '-') {
        const op = consume();
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    };

    const result = parseExpr();
    if (!Number.isFinite(result)) return 'Error';
    return Number(result.toFixed(8)).toString();
  } catch {
    return 'Error';
  }
}

/* =========================== 1. YOUTUBE APP =========================== */
const SAMPLE_VIDEOS = [
  {
    id: 'yt-1',
    title: 'Android Material 3 UI ডিজাইন ও ওয়েব অ্যাপ তৈরি',
    channel: 'Mafia Dev Academy',
    views: '142K views',
    duration: '12:45',
    durationSec: 765,
    thumbGradient: 'from-emerald-600 via-teal-800 to-slate-950',
    category: 'Tech',
    likes: 4200,
  },
  {
    id: 'yt-2',
    title: 'ঢাকার রাতের ড্রোন ৪কে ভিউ · Dhaka Night Drive',
    channel: 'Bangla Lens',
    views: '890K views',
    duration: '08:20',
    durationSec: 500,
    thumbGradient: 'from-indigo-600 via-blue-900 to-slate-950',
    category: 'Travel',
    likes: 18500,
  },
  {
    id: 'yt-3',
    title: 'রিয়েলিস্টিক ওয়েব ও মোবাইল অ্যাপ বিল্ডার টিউটোরিয়াল',
    channel: 'Code Bangla Pro',
    views: '64K views',
    duration: '18:10',
    durationSec: 1090,
    thumbGradient: 'from-rose-600 via-pink-900 to-slate-950',
    category: 'Coding',
    likes: 3100,
  },
  {
    id: 'yt-4',
    title: 'Lo-Fi Coding Beats · Focus Music for Developers',
    channel: 'Night Coder Radio',
    views: '2.1M views',
    duration: '45:00',
    durationSec: 2700,
    thumbGradient: 'from-amber-600 via-orange-900 to-slate-950',
    category: 'Music',
    likes: 54000,
  },
];

const YouTubeApp: React.FC<{ isBn: boolean; registerBackHandler: (fn: (() => boolean) | null) => void }> = ({
  isBn,
  registerBackHandler,
}) => {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('All');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [subscribed, setSubscribed] = useState<Record<string, boolean>>({});
  const [comments, setComments] = useState<Record<string, string[]>>({
    'yt-1': ['অসাধারণ টিউটোরিয়াল! খুব কাজের ভিডিও।'],
  });
  const [commentInput, setCommentInput] = useState('');
  const videoCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    registerBackHandler(() => {
      if (playingId) {
        setPlayingId(null);
        return true;
      }
      return false;
    });
    return () => registerBackHandler(null);
  }, [playingId, registerBackHandler]);

  const activeVideo = SAMPLE_VIDEOS.find((v) => v.id === playingId);

  useEffect(() => {
    if (!playingId || isPaused || !activeVideo) return;
    const stepMs = Math.round(1000 / speed);
    const t = window.setInterval(
      () => setElapsedSec((s) => (s + 1 >= activeVideo.durationSec ? 0 : s + 1)),
      stepMs
    );
    return () => window.clearInterval(t);
  }, [playingId, isPaused, speed, activeVideo]);

  useEffect(() => {
    const canvas = videoCanvasRef.current;
    if (!canvas || !playingId) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let frame = 0;

    const paletteMap: Record<string, [string, string, string]> = {
      'yt-1': ['#042F2E', '#10B981', '#38BDF8'],
      'yt-2': ['#1E1B4B', '#6366F1', '#F472B6'],
      'yt-3': ['#4C0519', '#F43F5E', '#FB923C'],
      'yt-4': ['#451A03', '#F59E0B', '#A855F7'],
    };
    const [bg, accent1, accent2] = paletteMap[playingId] || paletteMap['yt-1'];

    const draw = () => {
      if (!isPaused) frame += 0.04 * speed;
      const w = canvas.width;
      const h = canvas.height;
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, bg);
      g.addColorStop(1, '#05070B');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // Animated horizon & equalizer waveform
      ctx.strokeStyle = accent1;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const y = h * 0.55 + Math.sin(x * 0.03 + frame) * 18 + Math.cos(x * 0.015 - frame * 0.7) * 10;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      for (let i = 0; i < 16; i++) {
        const barH = 14 + Math.abs(Math.sin(frame * 1.4 + i * 0.6)) * 44;
        ctx.fillStyle = i % 2 === 0 ? `${accent1}88` : `${accent2}88`;
        ctx.fillRect(24 + i * 20, h - barH - 18, 12, barH);
      }

      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.arc(w * 0.78, h * 0.34, 24 + Math.sin(frame) * 5, 0, Math.PI * 2);
      ctx.fill();

      raf = window.requestAnimationFrame(draw);
    };
    draw();
    return () => window.cancelAnimationFrame(raf);
  }, [playingId, isPaused, speed]);

  const filtered = SAMPLE_VIDEOS.filter(
    (v) =>
      (cat === 'All' || v.category === cat) &&
      (v.title.toLowerCase().includes(query.toLowerCase()) ||
        v.channel.toLowerCase().includes(query.toLowerCase()))
  );

  if (activeVideo) {
    const curTime = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(elapsedSec % 60).padStart(2, '0')}`;
    const pct = Math.min(100, (elapsedSec / activeVideo.durationSec) * 100);
    const isLiked = !!likedIds[activeVideo.id];
    const isSub = !!subscribed[activeVideo.channel];
    return (
      <div className="flex h-full flex-col bg-[#0F0F0F] text-white">
        <div className="relative flex h-44 shrink-0 flex-col justify-between overflow-hidden bg-black p-3">
          <canvas
            ref={videoCanvasRef}
            width={340}
            height={176}
            className="pointer-events-none absolute inset-0 h-full w-full"
          />
          <div className="relative z-10 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setPlayingId(null)}
              className="rounded-full bg-black/55 p-1.5 hover:bg-black/80"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSpeed((sp) => (sp === 1 ? 1.5 : sp === 1.5 ? 2 : 1))}
                className="rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300"
              >
                {speed}x
              </button>
              <span className="rounded bg-black/60 px-2 py-0.5 font-mono text-[10px]">{activeVideo.channel}</span>
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => setElapsedSec((s) => Math.max(0, s - 10))}
              className="rounded-full bg-black/55 px-2 py-1 font-mono text-[10px] font-bold hover:bg-black/80"
            >
              -10s
            </button>
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-black/70 ring-1 ring-white/25 transition hover:scale-105"
            >
              {isPaused ? <Play className="h-6 w-6 fill-white" /> : <Pause className="h-6 w-6 fill-white" />}
            </button>
            <button
              type="button"
              onClick={() => setElapsedSec((s) => Math.min(activeVideo.durationSec, s + 10))}
              className="rounded-full bg-black/55 px-2 py-1 font-mono text-[10px] font-bold hover:bg-black/80"
            >
              +10s
            </button>
          </div>

          <div className="relative z-10">
            <div className="mb-1 flex justify-between font-mono text-[10px] text-white/90">
              <span>{curTime}</span>
              <span>{activeVideo.duration}</span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-white/25">
              <div className="h-full bg-red-600 transition-all" style={{ width: `${Math.max(4, pct)}%` }} />
            </div>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          <h3 className="text-sm font-bold leading-snug">{activeVideo.title}</h3>
          <p className="text-[11px] text-neutral-400">
            {activeVideo.views} · {activeVideo.channel}
          </p>

          <div className="flex items-center justify-between gap-2 border-y border-white/10 py-2">
            <button
              type="button"
              onClick={() => setLikedIds((p) => ({ ...p, [activeVideo.id]: !p[activeVideo.id] }))}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
                isLiked ? 'bg-red-600 text-white' : 'bg-white/10 text-neutral-200'
              }`}
            >
              <ThumbsUp className="h-3.5 w-3.5" />
              <span>{activeVideo.likes + (isLiked ? 1 : 0)}</span>
            </button>
            <button
              type="button"
              onClick={() => setSubscribed((p) => ({ ...p, [activeVideo.channel]: !p[activeVideo.channel] }))}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
                isSub ? 'bg-neutral-700 text-neutral-200' : 'bg-white text-black'
              }`}
            >
              {isSub ? (isBn ? 'সাবস্ক্রাইবড' : 'Subscribed') : isBn ? 'সাবস্ক্রাইব' : 'Subscribe'}
            </button>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-neutral-300">
              {isBn ? 'মন্তব্যসমূহ' : 'Comments'} ({(comments[activeVideo.id] || []).length})
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!commentInput.trim()) return;
                setComments((prev) => ({
                  ...prev,
                  [activeVideo.id]: [commentInput.trim(), ...(prev[activeVideo.id] || [])],
                }));
                setCommentInput('');
              }}
              className="flex gap-1.5"
            >
              <input
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder={isBn ? 'মন্তব্য লিখুন...' : 'Add a comment...'}
                className="min-w-0 flex-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs outline-none focus:ring-1 focus:ring-red-500"
              />
              <button type="submit" className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold">
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
            {(comments[activeVideo.id] || []).map((c, idx) => (
              <div key={idx} className="rounded-lg bg-white/5 p-2 text-xs text-neutral-200">
                {c}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[#0F0F0F] text-white">
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5">
        <AndroidAppIcon appId="youtube" sizeClass="h-6 w-7 rounded-md" />
        <span className="font-display text-sm font-bold tracking-tight">YouTube</span>
        <div className="ml-auto flex flex-1 items-center rounded-full bg-white/10 px-2.5 py-1">
          <Search className="mr-1.5 h-3.5 w-3.5 text-neutral-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isBn ? 'ভিডিও খুঁজুন' : 'Search YouTube'}
            className="w-full bg-transparent text-xs outline-none placeholder:text-neutral-400"
          />
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto border-b border-white/10 px-3 py-2 no-scrollbar">
        {['All', 'Tech', 'Coding', 'Travel', 'Music'].map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
              cat === c ? 'bg-white text-black' : 'bg-white/10 text-neutral-200'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {filtered.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => {
              setPlayingId(v.id);
              setElapsedSec(0);
              setIsPaused(false);
            }}
            className="w-full overflow-hidden rounded-xl bg-white/5 text-left transition hover:bg-white/10"
          >
            <div className={`relative flex h-32 items-center justify-center bg-gradient-to-br ${v.thumbGradient}`}>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60">
                <Play className="h-5 w-5 fill-white text-white" />
              </div>
              <span className="absolute right-2 bottom-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px]">
                {v.duration}
              </span>
            </div>
            <div className="p-2.5">
              <p className="line-clamp-2 text-xs font-semibold leading-snug text-white">{v.title}</p>
              <p className="mt-1 text-[11px] text-neutral-400">
                {v.channel} · {v.views}
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};

/* =========================== 2. CHROME APP =========================== */
interface ChromeTab {
  id: string;
  url: string;
  input: string;
  history: string[];
}

const ChromeApp: React.FC<{
  state: AndroidSimulatorState;
  activeProject: BuilderProject | null;
  activeProjectPreviewHtml: string;
  registerBackHandler: (fn: (() => boolean) | null) => void;
}> = ({ state, activeProject, activeProjectPreviewHtml, registerBackHandler }) => {
  const isBn = state.settings.language === 'bn';
  // Strictly starts on real Chrome Home — never hijacked by unrelated generated apps
  const [tabs, setTabs] = useState<ChromeTab[]>([
    { id: 'tab-1', url: 'home', input: '', history: [] },
  ]);
  const [activeTabId, setActiveTabId] = useState('tab-1');
  const [showTabSwitcher, setShowTabSwitcher] = useState(false);

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const currentUrl = activeTab.url;

  const updateActiveTab = (updater: (tab: ChromeTab) => ChromeTab) => {
    setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? updater(t) : t)));
  };

  useEffect(() => {
    registerBackHandler(() => {
      if (showTabSwitcher) {
        setShowTabSwitcher(false);
        return true;
      }
      if (activeTab.history.length > 0) {
        const prev = activeTab.history[activeTab.history.length - 1];
        updateActiveTab((t) => ({
          ...t,
          history: t.history.slice(0, -1),
          url: prev,
          input: prev === 'home' ? '' : prev,
        }));
        return true;
      }
      if (activeTab.url !== 'home') {
        updateActiveTab((t) => ({ ...t, url: 'home', input: '' }));
        return true;
      }
      return false;
    });
    return () => registerBackHandler(null);
  }, [showTabSwitcher, activeTab, registerBackHandler]);

  const navigateTo = (target: string) => {
    const trimmed = target.trim();
    const normalized =
      trimmed === 'home' || !trimmed
        ? 'home'
        : trimmed.includes('.') || trimmed.startsWith('http')
          ? trimmed.startsWith('http')
            ? trimmed
            : `https://${trimmed}`
          : `search://${trimmed}`;
    updateActiveTab((t) => ({
      ...t,
      history: t.url === normalized ? t.history : [...t.history, t.url],
      url: normalized,
      input: normalized === 'home' ? '' : normalized,
    }));
    setShowTabSwitcher(false);
  };

  const openNewTab = () => {
    const id = `tab-${Date.now()}`;
    setTabs((prev) => [...prev, { id, url: 'home', input: '', history: [] }]);
    setActiveTabId(id);
    setShowTabSwitcher(false);
  };

  const closeTab = (id: string) => {
    setTabs((prev) => {
      if (prev.length <= 1) {
        return [{ id: prev[0].id, url: 'home', input: '', history: [] }];
      }
      const next = prev.filter((t) => t.id !== id);
      if (id === activeTab.id && next[0]) setActiveTabId(next[0].id);
      return next;
    });
  };

  const getTabTitle = (tab: ChromeTab) => {
    if (tab.url === 'home') return isBn ? 'নতুন ট্যাব' : 'New Tab';
    if (tab.url === 'https://mafiastudio.local/app' && activeProject) return activeProject.name;
    if (tab.url.startsWith('search://')) return tab.url.replace('search://', '');
    return state.chromeBookmarks.find((b) => b.url === tab.url)?.title || tab.url.replace(/^https?:\/\//, '');
  };

  return (
    <div className="flex h-full flex-col bg-[#11151E] text-slate-100">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (activeTab.input.trim()) navigateTo(activeTab.input);
        }}
        className="flex items-center gap-1.5 border-b border-white/10 bg-[#0B0E14] px-2.5 py-2"
      >
        <button
          type="button"
          onClick={() => navigateTo('home')}
          className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
          title="Chrome Home"
        >
          <Home className="h-3.5 w-3.5" />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-full border border-white/10 bg-[#181E2A] px-2.5 py-1">
          <Lock className="h-3 w-3 shrink-0 text-emerald-400" />
          <input
            value={activeTab.input}
            onChange={(e) => {
              const val = e.target.value;
              updateActiveTab((t) => ({ ...t, input: val }));
            }}
            placeholder={isBn ? 'সার্চ বা URL লিখুন...' : 'Search or type URL'}
            className="min-w-0 flex-1 bg-transparent text-[11px] text-white outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowTabSwitcher((s) => !s)}
          className="flex h-6 min-w-[22px] items-center justify-center rounded border border-white/30 px-1 font-mono text-[10px] font-bold text-slate-200 hover:bg-white/10"
          title={isBn ? 'ট্যাব সমূহ' : 'Tabs'}
        >
          {tabs.length}
        </button>
        <button
          type="submit"
          className="rounded-lg bg-sky-600 px-2 py-1 text-[11px] font-semibold text-white"
        >
          Go
        </button>
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {showTabSwitcher ? (
          <div className="space-y-2.5 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-300">
                {isBn ? 'খোলা ট্যাব' : 'Open Tabs'} ({tabs.length})
              </span>
              <button
                type="button"
                onClick={openNewTab}
                className="flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isBn ? 'নতুন ট্যাব' : 'New Tab'}</span>
              </button>
            </div>
            <div className="space-y-2">
              {tabs.map((tab) => (
                <div
                  key={tab.id}
                  onClick={() => {
                    setActiveTabId(tab.id);
                    setShowTabSwitcher(false);
                  }}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border p-2.5 ${
                    tab.id === activeTab.id
                      ? 'border-sky-500/60 bg-sky-950/40'
                      : 'border-white/10 bg-white/5 hover:bg-white/10'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">{getTabTitle(tab)}</p>
                    <p className="truncate font-mono text-[10px] text-slate-400">{tab.url}</p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                    className="ml-2 rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : currentUrl === 'https://mafiastudio.local/app' && activeProject ? (
          <iframe
            title="Chrome Active Website"
            sandbox="allow-scripts allow-forms allow-modals"
            srcDoc={activeProjectPreviewHtml}
            className="h-full w-full bg-[#050608]"
          />
        ) : currentUrl.startsWith('search://') ? (
          <div className="space-y-3 p-3">
            <p className="text-xs text-slate-400">
              {isBn ? 'সার্চ ফলাফল:' : 'Results for:'}{' '}
              <span className="font-semibold text-white">{currentUrl.replace('search://', '')}</span>
            </p>
            {[
              {
                title: `${currentUrl.replace('search://', '')} — Wikipedia`,
                url: 'https://en.wikipedia.org',
                snippet: 'Complete encyclopedia overview, facts, and curated references.',
              },
              {
                title: `${currentUrl.replace('search://', '')} — MDN Web Docs`,
                url: 'https://developer.mozilla.org',
                snippet: 'Official technical documentation, interactive code guides, and standards.',
              },
              {
                title: `${currentUrl.replace('search://', '')} — Android Developers`,
                url: 'https://developer.android.com',
                snippet: 'Modern Kotlin, Material 3 UI, and mobile architecture documentation.',
              },
            ].map((r, i) => (
              <button
                key={i}
                type="button"
                onClick={() => navigateTo(r.url)}
                className="w-full rounded-xl border border-white/10 bg-white/5 p-3 text-left hover:bg-white/10"
              >
                <p className="text-[10px] text-emerald-400">{r.url}</p>
                <p className="mt-0.5 text-xs font-bold text-sky-400">{r.title}</p>
                <p className="mt-1 text-[11px] text-slate-400">{r.snippet}</p>
              </button>
            ))}
          </div>
        ) : currentUrl !== 'home' ? (
          <div className="space-y-3 p-3.5">
            <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 p-3">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-sky-400" />
                <span className="truncate font-mono text-[11px] text-sky-300">{currentUrl}</span>
              </div>
              <h3 className="mt-2 text-sm font-bold text-white">
                {state.chromeBookmarks.find((b) => b.url === currentUrl)?.title || currentUrl.replace(/^https?:\/\//, '')}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                {state.chromeBookmarks.find((b) => b.url === currentUrl)?.description ||
                  (isBn
                    ? 'নিরাপদ HTTPS ব্রাউজার রিডার ভিউ সচল রয়েছে। উপরে যেকোনো নতুন URL বা সার্চ লিখে ব্রাউজ করুন।'
                    : 'Secure HTTPS browser reader view active. Enter any URL above to navigate.')}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4 p-4">
            <div className="pt-2 text-center">
              <div className="mx-auto mb-2 inline-flex">
                <AndroidAppIcon appId="chrome" sizeClass="h-12 w-12 rounded-2xl" />
              </div>
              <h3 className="text-base font-bold">Google Chrome</h3>
              <p className="text-[11px] text-slate-400">
                {isBn ? 'দ্রুত ও নিরাপদ মোবাইল ব্রাউজার' : 'Fast mobile web browser'}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-slate-400">
                {isBn ? 'বুকমার্কসমূহ' : 'Bookmarks'}
              </p>
              {state.chromeBookmarks.map((bm) => (
                <button
                  key={bm.id}
                  type="button"
                  onClick={() => navigateTo(bm.url)}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 p-2.5 text-left hover:bg-white/10"
                >
                  <Bookmark className="h-4 w-4 shrink-0 text-sky-400" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{bm.title}</p>
                    <p className="truncate font-mono text-[10px] text-slate-400">{bm.url}</p>
                  </div>
                </button>
              ))}
            </div>

            {activeProject && activeProject.targetType !== 'android' && (
              <button
                type="button"
                onClick={() => navigateTo('https://mafiastudio.local/app')}
                className="flex w-full items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-950/35 p-3 text-left hover:bg-emerald-950/55"
              >
                <div>
                  <p className="text-xs font-bold text-emerald-300">{activeProject.name}</p>
                  <p className="text-[10px] text-slate-400">
                    {isBn ? 'লোকাল ওয়েবসাইট বুকমার্ক খুলুন' : 'Open local website bookmark'}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 text-emerald-400" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/* =========================== 3. GMAIL APP =========================== */
const GmailApp: React.FC<{
  state: AndroidSimulatorState;
  setState: React.Dispatch<React.SetStateAction<AndroidSimulatorState>>;
  registerBackHandler: (fn: (() => boolean) | null) => void;
}> = ({ state, setState, registerBackHandler }) => {
  const isBn = state.settings.language === 'bn';
  const [folder, setFolder] = useState<'inbox' | 'sent' | 'starred'>('inbox');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [toEmail, setToEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');

  useEffect(() => {
    registerBackHandler(() => {
      if (composing) {
        setComposing(false);
        return true;
      }
      if (selectedId) {
        setSelectedId(null);
        return true;
      }
      return false;
    });
    return () => registerBackHandler(null);
  }, [composing, selectedId, registerBackHandler]);

  const list = state.emails.filter((e) =>
    folder === 'starred' ? e.folder === 'starred' : e.folder === folder
  );
  const selected = state.emails.find((e) => e.id === selectedId);

  if (composing) {
    return (
      <div className="flex h-full flex-col bg-[#0E1118] text-slate-100">
        <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
          <button type="button" onClick={() => setComposing(false)} className="rounded-lg p-1 hover:bg-white/10">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <span className="text-xs font-bold">{isBn ? 'নতুন ইমেইল' : 'Compose'}</span>
          <button
            type="button"
            onClick={() => {
              if (!toEmail.trim() || !subject.trim()) return;
              const newMail: SimEmail = {
                id: `em-${Date.now()}`,
                folder: 'sent',
                fromName: 'Me',
                fromEmail: 'developer@phone.local',
                toEmail: toEmail.trim(),
                subject: subject.trim(),
                body: body.trim() || '(No content)',
                timestamp: Date.now(),
                unread: false,
              };
              setState((prev) => ({ ...prev, emails: [newMail, ...prev.emails] }));
              setToEmail('');
              setSubject('');
              setBody('');
              setComposing(false);
              setFolder('sent');
            }}
            className="flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white"
          >
            <Send className="h-3 w-3" />
            <span>{isBn ? 'পাঠান' : 'Send'}</span>
          </button>
        </div>
        <div className="flex-1 space-y-2.5 p-3">
          <input
            value={toEmail}
            onChange={(e) => setToEmail(e.target.value)}
            placeholder={isBn ? 'প্রাপক (To)' : 'To'}
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs outline-none focus:border-red-500"
          />
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder={isBn ? 'বিষয় (Subject)' : 'Subject'}
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs outline-none focus:border-red-500"
          />
          <textarea
            rows={8}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={isBn ? 'ইমেইল লিখুন...' : 'Compose email...'}
            className="w-full resize-none rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs outline-none focus:border-red-500"
          />
        </div>
      </div>
    );
  }

  if (selected) {
    return (
      <div className="flex h-full flex-col bg-[#0E1118] text-slate-100">
        <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
          <button type="button" onClick={() => setSelectedId(null)} className="rounded-lg p-1 hover:bg-white/10">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setState((prev) => ({
                ...prev,
                emails: prev.emails.filter((m) => m.id !== selected.id),
              }));
              setSelectedId(null);
            }}
            className="rounded-lg p-1.5 text-red-400 hover:bg-red-950/50"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
          <h3 className="text-sm font-bold">{selected.subject}</h3>
          <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-[11px]">
            <p className="font-semibold text-white">{selected.fromName}</p>
            <p className="text-slate-400">{selected.fromEmail}</p>
          </div>
          <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-200">{selected.body}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-full flex-col bg-[#0E1118] text-slate-100">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <Mail className="h-4 w-4 text-red-500" />
          <span className="font-display text-sm font-bold">Gmail</span>
        </div>
        <div className="flex gap-1">
          {(['inbox', 'starred', 'sent'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFolder(f)}
              className={`rounded-lg px-2 py-1 text-[10px] font-semibold capitalize ${
                folder === f ? 'bg-red-600 text-white' : 'bg-white/10 text-slate-300'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 divide-y divide-white/5 overflow-y-auto">
        {list.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {isBn ? 'কোনো ইমেইল নেই' : 'No emails in this folder'}
          </div>
        ) : (
          list.map((em) => (
            <button
              key={em.id}
              type="button"
              onClick={() => {
                setSelectedId(em.id);
                if (em.unread) {
                  setState((prev) => ({
                    ...prev,
                    emails: prev.emails.map((x) => (x.id === em.id ? { ...x, unread: false } : x)),
                  }));
                }
              }}
              className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left hover:bg-white/5"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-600/20 text-xs font-bold text-red-400">
                {em.fromName.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className={`truncate text-xs ${em.unread ? 'font-bold text-white' : 'font-medium text-slate-300'}`}>
                    {em.fromName}
                  </span>
                  {em.unread && <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" />}
                </div>
                <p className="truncate text-[11px] font-semibold text-slate-200">{em.subject}</p>
                <p className="truncate text-[10px] text-slate-400">{em.body}</p>
              </div>
            </button>
          ))
        )}
      </div>

      <button
        type="button"
        onClick={() => setComposing(true)}
        className="absolute right-3 bottom-3 flex items-center gap-1.5 rounded-2xl bg-red-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-lg hover:bg-red-700"
      >
        <Plus className="h-4 w-4" />
        <span>{isBn ? 'কম্পোজ' : 'Compose'}</span>
      </button>
    </div>
  );
};

/* =========================== 4. GOOGLE SEARCH APP =========================== */
const GoogleApp: React.FC<{
  state: AndroidSimulatorState;
  openBuiltinApp: (id: BuiltinAppId) => void;
  registerBackHandler: (fn: (() => boolean) | null) => void;
}> = ({ state, openBuiltinApp, registerBackHandler }) => {
  const isBn = state.settings.language === 'bn';
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');

  useEffect(() => {
    registerBackHandler(() => {
      if (submitted) {
        setSubmitted('');
        return true;
      }
      return false;
    });
    return () => registerBackHandler(null);
  }, [submitted, registerBackHandler]);

  const calcResult = useMemo(() => {
    if (!submitted) return null;
    if (/^[0-9+\-*/().%\s]+$/.test(submitted)) {
      const res = evaluateMathExpression(submitted);
      return res !== 'Error' ? res : null;
    }
    return null;
  }, [submitted]);

  return (
    <div className="flex h-full flex-col bg-[#0B0D14] p-3.5 text-slate-100">
      <div className="pt-4 text-center">
        <span className="font-display text-2xl font-extrabold tracking-tight">
          <span className="text-blue-500">G</span>
          <span className="text-red-500">o</span>
          <span className="text-yellow-400">o</span>
          <span className="text-blue-500">g</span>
          <span className="text-green-500">l</span>
          <span className="text-red-500">e</span>
        </span>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim()) setSubmitted(query.trim());
        }}
        className="mt-4 flex items-center gap-2 rounded-full border border-white/15 bg-[#151A26] px-3.5 py-2"
      >
        <Search className="h-4 w-4 text-slate-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={isBn ? 'যেকোনো কিছু খুঁজুন বা হিসাব করুন...' : 'Search or calculate...'}
          className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none"
        />
        {query && (
          <button type="button" onClick={() => { setQuery(''); setSubmitted(''); }} className="text-[10px] text-slate-400">
            ✕
          </button>
        )}
      </form>

      <div className="mt-4 flex-1 space-y-3 overflow-y-auto">
        {submitted ? (
          <div className="space-y-2.5">
            {calcResult && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/35 p-3">
                <p className="text-[10px] text-emerald-300">{submitted} =</p>
                <p className="font-mono text-xl font-bold text-white">{calcResult}</p>
              </div>
            )}
            <div className="rounded-xl border border-white/10 bg-white/5 p-3">
              <p className="text-[10px] text-sky-400">Knowledge Card · Google</p>
              <p className="mt-1 text-sm font-bold text-white">{submitted}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                {isBn
                  ? `"${submitted}" সম্পর্কে দ্রুত তথ্য ও মোবাইল ওয়েব রিসোর্স প্রস্তুত রয়েছে।`
                  : `Instant overview and web resources matched for "${submitted}".`}
              </p>
              <button
                type="button"
                onClick={() => openBuiltinApp('chrome')}
                className="mt-2.5 rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white"
              >
                {isBn ? 'Chrome-এ ওপেন করুন' : 'Open in Chrome'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-sky-950/60 to-slate-900 p-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-slate-400">{isBn ? 'ঢাকা, বাংলাদেশ' : 'Dhaka, Bangladesh'}</p>
                  <p className="text-lg font-bold text-white">29°C · Clear</p>
                </div>
                <span className="text-2xl">🌤️</span>
              </div>
            </div>

            <p className="text-[11px] font-semibold text-slate-400">
              {isBn ? 'দ্রুত সার্চ সাজেশন' : 'Trending Searches'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {['Dhaka Weather', '25*14+80', 'Android 14 Tips', 'Bangla News'].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setQuery(tag);
                    setSubmitted(tag);
                  }}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-slate-200 hover:bg-white/10"
                >
                  {tag}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/* =========================== 5. GOOGLE MAPS APP =========================== */
const MAP_PLACES = [
  { id: 'dhaka', name: 'Dhaka Center (Motijheel)', x: 165, y: 170, eta: '0 min', dist: '0 km' },
  { id: 'gulshan', name: 'Gulshan 2 Circle', x: 205, y: 85, eta: '18 min', dist: '7.4 km' },
  { id: 'dhanmondi', name: 'Dhanmondi Lake', x: 105, y: 145, eta: '12 min', dist: '4.1 km' },
  { id: 'uttara', name: 'Uttara Sector 7', x: 180, y: 38, eta: '34 min', dist: '16.8 km' },
  { id: 'airport', name: 'Hazrat Shahjalal Airport', x: 225, y: 58, eta: '28 min', dist: '13.5 km' },
  { id: 'banani', name: 'Banani Road 11', x: 185, y: 102, eta: '16 min', dist: '6.2 km' },
  { id: 'mirpur', name: 'Mirpur 10 Circle', x: 96, y: 74, eta: '24 min', dist: '10.3 km' },
  { id: 'shahbagh', name: 'Shahbagh Square', x: 138, y: 158, eta: '7 min', dist: '2.3 km' },
];

const MapsApp: React.FC<{ isBn: boolean }> = ({ isBn }) => {
  const [search, setSearch] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [layer, setLayer] = useState<'streets' | 'satellite'>('streets');
  const [selectedPlaceId, setSelectedPlaceId] = useState('gulshan');
  const [navigating, setNavigating] = useState(false);

  const selected = MAP_PLACES.find((p) => p.id === selectedPlaceId) || MAP_PLACES[1];
  const matches = MAP_PLACES.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="relative flex h-full flex-col bg-[#0E1726] text-white">
      <div className="z-10 flex items-center gap-2 border-b border-white/10 bg-[#0B1220]/95 px-2.5 py-2">
        <MapPin className="h-4 w-4 text-emerald-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={isBn ? 'এলাকা খুঁজুন (Gulshan, Uttara...)' : 'Search location...'}
          className="min-w-0 flex-1 bg-transparent text-xs outline-none"
        />
      </div>

      {navigating && (
        <div className="z-10 flex items-center gap-2 bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white">
          <Navigation className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {isBn
              ? `সোজাসুজি এগিয়ে ${selected.name}-এর দিকে যান (${selected.eta})`
              : `Head north toward ${selected.name} · ${selected.eta}`}
          </span>
        </div>
      )}

      {search && matches.length > 0 && (
        <div className="z-20 border-b border-white/10 bg-[#0B1220] px-2 py-1.5">
          {matches.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setSelectedPlaceId(m.id);
                setSearch('');
              }}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs hover:bg-white/10"
            >
              <span>{m.name}</span>
              <span className="text-[10px] text-slate-400">{m.dist}</span>
            </button>
          ))}
        </div>
      )}

      <div
        className={`relative flex-1 cursor-grab overflow-hidden active:cursor-grabbing ${
          layer === 'satellite' ? 'bg-[#091512]' : 'bg-[#132033]'
        }`}
        onPointerDown={(e) => {
          dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          const dx = Math.max(-75, Math.min(75, dragRef.current.px + (e.clientX - dragRef.current.x)));
          const dy = Math.max(-60, Math.min(60, dragRef.current.py + (e.clientY - dragRef.current.y)));
          setPan({ x: dx, y: dy });
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerLeave={() => {
          dragRef.current = null;
        }}
      >
        <svg
          viewBox="0 0 320 240"
          className="h-full w-full transition-transform duration-150"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
        >
          <rect width="320" height="240" fill={layer === 'satellite' ? '#0C1E17' : '#132033'} />
          {layer === 'satellite' && (
            <g opacity="0.28">
              <rect x="18" y="20" width="60" height="44" rx="6" fill="#14532D" />
              <rect x="220" y="130" width="70" height="50" rx="8" fill="#166534" />
              <circle cx="108" cy="145" r="24" fill="#1E3A8A" />
            </g>
          )}
          {/* Roads & River */}
          <path d="M0 190 Q90 175 180 210 T320 195" stroke="#1D4ED8" strokeWidth="14" fill="none" opacity="0.55" />
          <path d="M40 0 L165 170 L280 240" stroke="#334155" strokeWidth="4" fill="none" />
          <path d="M180 0 L165 170 L95 240" stroke="#475569" strokeWidth="5" fill="none" />
          <path d="M0 110 L320 95" stroke="#334155" strokeWidth="3.5" fill="none" />
          <path d="M105 145 L205 85" stroke="#334155" strokeWidth="3" fill="none" />

          {/* Active Route Line */}
          <line
            x1="165"
            y1="170"
            x2={selected.x}
            y2={selected.y}
            stroke={navigating ? '#10B981' : '#38BDF8'}
            strokeWidth="3.5"
            strokeDasharray={navigating ? 'none' : '5 4'}
          />

          {/* Pins */}
          {MAP_PLACES.map((p) => (
            <g
              key={p.id}
              onClick={() => setSelectedPlaceId(p.id)}
              className="cursor-pointer"
            >
              <circle
                cx={p.x}
                cy={p.y}
                r={p.id === selected.id ? 7 : 4.5}
                fill={p.id === 'dhaka' ? '#3B82F6' : p.id === selected.id ? '#EF4444' : '#10B981'}
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
              <text x={p.x + 8} y={p.y + 3} fontSize="8" fill="#E2E8F0" fontWeight="600">
                {p.name.split(' ')[0]}
              </text>
            </g>
          ))}
        </svg>

        <div className="absolute right-2.5 top-2.5 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setLayer((l) => (l === 'streets' ? 'satellite' : 'streets'))}
            className="rounded-lg bg-black/75 p-1.5 text-white hover:bg-black"
            title={isBn ? 'ম্যাপ লেয়ার' : 'Map Layer'}
          >
            <Layers className="h-3.5 w-3.5 text-emerald-400" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.2).toFixed(1)))}
            className="rounded-lg bg-black/70 p-1.5 text-white hover:bg-black"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.8, +(z - 0.2).toFixed(1)))}
            className="rounded-lg bg-black/70 p-1.5 text-white hover:bg-black"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => { setPan({ x: 0, y: 0 }); setZoom(1); }}
            className="rounded-lg bg-black/70 p-1.5 text-white hover:bg-black"
            title="Recenter"
          >
            <Compass className="h-3.5 w-3.5 text-sky-400" />
          </button>
        </div>
      </div>

      <div className="border-t border-white/10 bg-[#0B1220] p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold">{selected.name}</p>
            <p className="text-[11px] text-emerald-400">
              {selected.eta} · {selected.dist}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setNavigating((n) => !n)}
            className={`flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold ${
              navigating ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'
            }`}
          >
            <Navigation className="h-3.5 w-3.5" />
            <span>{navigating ? (isBn ? 'বন্ধ' : 'Stop') : isBn ? 'ডিরেকশন' : 'Start'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

/* =========================== 6. PLAY STORE APP =========================== */
const PlayStoreApp: React.FC<{
  state: AndroidSimulatorState;
  activeProject: BuilderProject | null;
  installProjectApp: (project: BuilderProject, autoOpen?: boolean) => InstalledGeneratedApp;
  openGeneratedApp: (app: InstalledGeneratedApp) => void;
  uninstallApp: (appId: string) => void;
  openBuiltinApp: (id: BuiltinAppId) => void;
}> = ({ state, activeProject, installProjectApp, openGeneratedApp, uninstallApp, openBuiltinApp }) => {
  const isBn = state.settings.language === 'bn';
  const [tab, setTab] = useState<'apps' | 'installed'>('apps');

  const activeInstalled = activeProject
    ? state.installedApps.find((a) => a.id === activeProject.id)
    : undefined;

  return (
    <div className="flex h-full flex-col bg-[#0B0E14] text-slate-100">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <AndroidAppIcon appId="playstore" sizeClass="h-6 w-6 rounded-md" />
          <span className="font-display text-sm font-bold">Google Play</span>
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setTab('apps')}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
              tab === 'apps' ? 'bg-emerald-600 text-white' : 'bg-white/10 text-slate-300'
            }`}
          >
            {isBn ? 'অ্যাপস' : 'Apps'}
          </button>
          <button
            type="button"
            onClick={() => setTab('installed')}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
              tab === 'installed' ? 'bg-emerald-600 text-white' : 'bg-white/10 text-slate-300'
            }`}
          >
            {isBn ? 'ইনস্টল্ড' : 'Manage'} ({state.installedApps.length})
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {tab === 'apps' && activeProject && (
          <div className="rounded-2xl border border-emerald-500/35 bg-gradient-to-br from-emerald-950/60 to-slate-900 p-3">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
              AI Studio App Ready
            </span>
            <div className="mt-2 flex items-center gap-3">
              <GeneratedAppBadge
                name={activeProject.androidConfig.appName || activeProject.name}
                iconColor={activeProject.androidConfig.iconColor}
                iconSymbol={activeProject.androidConfig.iconSymbol}
                sizeClass="h-12 w-12 rounded-2xl"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-white">
                  {activeProject.androidConfig.appName || activeProject.name}
                </p>
                <p className="truncate text-[10px] text-slate-400">
                  {activeProject.androidConfig.packageName} · v{activeProject.currentVersion}
                </p>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              {activeInstalled ? (
                <>
                  <button
                    type="button"
                    onClick={() => openGeneratedApp(activeInstalled)}
                    className="flex-1 rounded-xl bg-emerald-600 py-1.5 text-xs font-bold text-white"
                  >
                    {isBn ? 'খুলুন' : 'Open'}
                  </button>
                  <button
                    type="button"
                    onClick={() => installProjectApp(activeProject, true)}
                    className="rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold"
                  >
                    {isBn ? 'আপডেট' : 'Update'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => installProjectApp(activeProject, true)}
                  className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white"
                >
                  {isBn ? 'ফোনে ইনস্টল করুন' : 'Install on Phone'}
                </button>
              )}
            </div>
          </div>
        )}

        {tab === 'installed' ? (
          state.installedApps.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/5 p-5 text-center text-xs text-slate-400">
              {isBn
                ? 'এখনো কোনো AI জেনারেটেড অ্যাপ ইনস্টল করা হয়নি।'
                : 'No AI generated apps installed yet.'}
            </div>
          ) : (
            state.installedApps.map((app) => (
              <div
                key={app.id}
                className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 p-2.5"
              >
                <GeneratedAppBadge
                  name={app.name}
                  iconColor={app.iconColor}
                  iconSymbol={app.iconSymbol}
                  iconSvgDataUrl={app.iconSvgDataUrl}
                  sizeClass="h-10 w-10 rounded-xl"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold">{app.name}</p>
                  <p className="truncate text-[10px] text-slate-400">v{app.version}</p>
                </div>
                <button
                  type="button"
                  onClick={() => openGeneratedApp(app)}
                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  {isBn ? 'খুলুন' : 'Open'}
                </button>
                <button
                  type="button"
                  onClick={() => uninstallApp(app.id)}
                  className="rounded-lg bg-red-950/60 px-2 py-1 text-[11px] font-semibold text-red-400"
                >
                  {isBn ? 'মুছুন' : 'Remove'}
                </button>
              </div>
            ))
          )
        ) : (
          <div className="space-y-2">
            <p className="text-[11px] font-semibold text-slate-400">
              {isBn ? 'সিস্টেম অ্যাপস' : 'Essential Built-in Apps'}
            </p>
            {(['youtube', 'maps', 'gmail', 'chrome'] as BuiltinAppId[]).map((bid) => (
              <div
                key={bid}
                className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-2.5"
              >
                <AndroidAppIcon appId={bid} sizeClass="h-10 w-10 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold capitalize">{bid}</p>
                  <p className="text-[10px] text-emerald-400">4.8 ★ · Installed</p>
                </div>
                <button
                  type="button"
                  onClick={() => openBuiltinApp(bid)}
                  className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold"
                >
                  {isBn ? 'খুলুন' : 'Open'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* =========================== 7. CAMERA APP =========================== */
const CAMERA_FILTERS: Array<{ id: 'normal' | 'vivid' | 'noir' | 'warm'; label: string; css: string }> = [
  { id: 'normal', label: 'Normal', css: 'none' },
  { id: 'vivid', label: 'Vivid', css: 'saturate(1.6) contrast(1.12)' },
  { id: 'noir', label: 'Noir', css: 'grayscale(1) contrast(1.25)' },
  { id: 'warm', label: 'Warm', css: 'sepia(0.38) saturate(1.3)' },
];

const CameraApp: React.FC<{
  isBn: boolean;
  saveCapturedPhoto: (dataUrl: string, title?: string) => void;
  openBuiltinApp: (id: BuiltinAppId) => void;
  latestPhoto?: SimPhoto;
}> = ({ isBn, saveCapturedPhoto, openBuiltinApp, latestPhoto }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hasLiveCam, setHasLiveCam] = useState(false);
  const [mode, setMode] = useState<'photo' | 'video'>('photo');
  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [flashMsg, setFlashMsg] = useState('');
  const [shutterFlash, setShutterFlash] = useState(false);
  const [filterId, setFilterId] = useState<'normal' | 'vivid' | 'noir' | 'warm'>('normal');
  const [gridOn, setGridOn] = useState(true);
  const [zoom, setZoom] = useState<1 | 2>(1);

  const activeFilter = CAMERA_FILTERS.find((f) => f.id === filterId) || CAMERA_FILTERS[0];

  useEffect(() => {
    let mounted = true;
    let streamRef: MediaStream | null = null;
    void (async () => {
      try {
        const stream = await requestCameraStream('environment');
        if (!mounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          streamRef = stream;
          videoRef.current.srcObject = stream;
          setHasLiveCam(true);
        }
      } catch {
        // Studio simulator viewfinder fallback
      }
    })();
    return () => {
      mounted = false;
      if (streamRef) streamRef.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => setRecSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [recording]);

  const handleCapture = () => {
    if (mode === 'video') {
      if (recording) {
        setRecording(false);
        setFlashMsg(isBn ? 'ভিডিও রেকর্ড সেভ হয়েছে' : 'Video saved');
        window.setTimeout(() => setFlashMsg(''), 1800);
      } else {
        setRecSec(0);
        setRecording(true);
      }
      return;
    }

    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 160);

    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.filter = activeFilter.css;
      if (hasLiveCam && videoRef.current && videoRef.current.readyState >= 2) {
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      } else {
        const grad = ctx.createLinearGradient(0, 0, 480, 360);
        grad.addColorStop(0, '#0F172A');
        grad.addColorStop(0.5, '#065F46');
        grad.addColorStop(1, '#1E293B');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 480, 360);
        ctx.fillStyle = '#34D399';
        ctx.beginPath();
        ctx.arc(360, 95, 42 * zoom * 0.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.font = 'bold 20px system-ui, sans-serif';
        ctx.fillText(`Mafia Camera (${activeFilter.label}) · ${new Date().toLocaleTimeString()}`, 24, 324);
      }
      const url = canvas.toDataURL('image/png');
      saveCapturedPhoto(url);
      setFlashMsg(isBn ? 'ছবি গ্যালারিতে সেভ হয়েছে!' : 'Saved to Gallery!');
      window.setTimeout(() => setFlashMsg(''), 1600);
    }
  };

  return (
    <div className="relative flex h-full flex-col bg-black text-white">
      <div className="flex items-center justify-between bg-black/90 px-3 py-1.5 text-[10px]">
        <button
          type="button"
          onClick={() => setGridOn((g) => !g)}
          className={`flex items-center gap-1 rounded px-2 py-1 ${gridOn ? 'bg-amber-500/25 text-amber-300' : 'text-slate-400'}`}
        >
          <Grid3x3 className="h-3.5 w-3.5" />
          <span>Grid</span>
        </button>
        <div className="flex gap-1">
          {CAMERA_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterId(f.id)}
              className={`rounded px-1.5 py-0.5 font-semibold ${
                filterId === f.id ? 'bg-amber-500 text-black' : 'bg-white/10 text-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setZoom((z) => (z === 1 ? 2 : 1))}
          className="rounded bg-white/10 px-2 py-0.5 font-mono font-bold text-emerald-300"
        >
          {zoom}x
        </button>
      </div>

      <div className="relative flex-1 overflow-hidden bg-slate-950">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          style={{ filter: activeFilter.css, transform: `scale(${zoom})` }}
          className={`h-full w-full object-cover transition-transform ${hasLiveCam ? 'block' : 'hidden'}`}
        />
        {!hasLiveCam && (
          <div
            style={{ filter: activeFilter.css, transform: `scale(${zoom})` }}
            className="flex h-full flex-col items-center justify-center bg-gradient-to-br from-emerald-950 via-slate-900 to-black p-4 text-center transition-transform"
          >
            <div className="rounded-2xl border border-emerald-400/35 p-4">
              <Camera className="mx-auto h-10 w-10 text-emerald-400 opacity-85" />
              <p className="mt-2 text-xs font-semibold text-slate-200">
                {isBn ? 'প্রো ক্যামেরা ভিউফাইন্ডার' : 'Pro Camera Viewfinder'}
              </p>
              <p className="mt-1 text-[10px] text-slate-400">
                {isBn ? 'শাটার চাপলেই রিয়েল ছবি গ্যালারিতে সেভ হবে' : 'Tap shutter to save crisp photo to Gallery'}
              </p>
            </div>
          </div>
        )}
        {gridOn && (
          <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-25">
            {Array.from({ length: 9 }).map((_, idx) => (
              <div key={idx} className="border border-white/40" />
            ))}
          </div>
        )}
        {shutterFlash && <div className="pointer-events-none absolute inset-0 bg-white/85" />}
        {recording && (
          <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-red-600/90 px-2.5 py-0.5 font-mono text-[10px] font-bold">
            <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
            REC 00:{String(recSec).padStart(2, '0')}
          </div>
        )}
        {flashMsg && (
          <div className="absolute inset-x-4 top-10 rounded-lg bg-black/80 py-1.5 text-center text-xs font-semibold text-emerald-300">
            {flashMsg}
          </div>
        )}
      </div>

      <div className="bg-black px-4 py-3">
        <div className="mb-3 flex justify-center gap-5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => { setRecording(false); setMode('photo'); }}
            className={mode === 'photo' ? 'text-amber-400' : 'text-slate-400'}
          >
            {isBn ? 'ফটো' : 'PHOTO'}
          </button>
          <button
            type="button"
            onClick={() => setMode('video')}
            className={mode === 'video' ? 'text-amber-400' : 'text-slate-400'}
          >
            {isBn ? 'ভিডিও' : 'VIDEO'}
          </button>
        </div>

        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => openBuiltinApp('gallery')}
            className="h-10 w-10 overflow-hidden rounded-xl border border-white/20 bg-slate-800"
            title={isBn ? 'গ্যালারি' : 'Gallery'}
          >
            {latestPhoto ? (
              <img src={latestPhoto.dataUrl} alt="latest" className="h-full w-full object-cover" />
            ) : (
              <ImageIcon className="m-auto h-5 w-5 text-slate-400" />
            )}
          </button>

          <button
            type="button"
            onClick={handleCapture}
            className={`flex h-14 w-14 items-center justify-center rounded-full border-4 border-white transition active:scale-90 ${
              mode === 'video' && recording ? 'bg-red-600' : 'bg-white/20'
            }`}
            aria-label="Camera Shutter"
          >
            <span className={`rounded-full ${mode === 'video' ? 'h-6 w-6 bg-red-500' : 'h-10 w-10 bg-white'}`} />
          </button>

          <button
            type="button"
            onClick={() => openBuiltinApp('files')}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-slate-300"
            title="DCIM Files"
          >
            <Folder className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

/* =========================== 8. GALLERY APP =========================== */
const GalleryApp: React.FC<{
  state: AndroidSimulatorState;
  deletePhoto: (id: string) => void;
  registerBackHandler: (fn: (() => boolean) | null) => void;
}> = ({ state, deletePhoto, registerBackHandler }) => {
  const isBn = state.settings.language === 'bn';
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    registerBackHandler(() => {
      if (selectedId) {
        setSelectedId(null);
        return true;
      }
      return false;
    });
    return () => registerBackHandler(null);
  }, [selectedId, registerBackHandler]);

  const activePhoto = state.photos.find((p) => p.id === selectedId);
  if (activePhoto) {
    return (
      <div className="flex h-full flex-col bg-black text-white">
        <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
          <button type="button" onClick={() => setSelectedId(null)} className="rounded-lg p-1 hover:bg-white/10">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <span className="truncate text-xs font-semibold">{activePhoto.title}</span>
          <button
            type="button"
            onClick={() => {
              deletePhoto(activePhoto.id);
              setSelectedId(null);
            }}
            className="rounded-lg p-1.5 text-red-400 hover:bg-red-950/60"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-1 items-center justify-center p-2">
          <img src={activePhoto.dataUrl} alt={activePhoto.title} className="max-h-full max-w-full rounded-lg object-contain" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[#0A0D14] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
        <span className="font-display text-sm font-bold">{isBn ? 'গ্যালারি' : 'Gallery'}</span>
        <span className="text-[11px] text-slate-400">{state.photos.length} {isBn ? 'ছবি' : 'photos'}</span>
      </div>
      <div className="grid flex-1 grid-cols-3 content-start gap-1.5 overflow-y-auto p-2">
        {state.photos.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setSelectedId(p.id)}
            className="aspect-square overflow-hidden rounded-lg border border-white/10 bg-slate-900"
          >
            <img src={p.dataUrl} alt={p.title} className="h-full w-full object-cover" />
          </button>
        ))}
      </div>
    </div>
  );
};

/* =========================== 9. CALCULATOR APP =========================== */
const CalculatorApp: React.FC = () => {
  const [expr, setExpr] = useState('');
  const [result, setResult] = useState('0');
  const [history, setHistory] = useState<string[]>([]);
  const [showHist, setShowHist] = useState(false);

  const handleKey = (k: string) => {
    if (k === 'C') {
      setExpr('');
      setResult('0');
      return;
    }
    if (k === 'DEL') {
      setExpr((prev) => prev.slice(0, -1));
      return;
    }
    if (k === 'π') {
      setExpr((prev) => prev + '3.14159');
      return;
    }
    if (k === '√' || k === 'x²') {
      const baseStr = expr ? evaluateMathExpression(expr) : result;
      const num = Number(baseStr);
      if (!Number.isFinite(num) || (k === '√' && num < 0)) {
        setResult('Error');
        return;
      }
      const nextVal = k === '√' ? Number(Math.sqrt(num).toFixed(8)).toString() : Number((num * num).toFixed(8)).toString();
      setResult(nextVal);
      setHistory((h) => [`${k}(${baseStr}) = ${nextVal}`, ...h].slice(0, 8));
      setExpr(nextVal);
      return;
    }
    if (k === '=') {
      if (!expr) return;
      const out = evaluateMathExpression(expr);
      setResult(out);
      if (out !== 'Error') {
        setHistory((h) => [`${expr} = ${out}`, ...h].slice(0, 8));
      }
      return;
    }
    setExpr((prev) => prev + k);
  };

  const keys = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', 'DEL', '='];

  return (
    <div className="flex h-full flex-col justify-between bg-[#07090F] p-3 text-white">
      {showHist ? (
        <div className="flex-1 space-y-1.5 overflow-y-auto pb-2">
          <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
            <span className="text-[11px] font-bold text-slate-300">History</span>
            <button type="button" onClick={() => setShowHist(false)} className="text-[11px] text-emerald-400">Done</button>
          </div>
          {history.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No calculations yet</p>
          ) : (
            history.map((item, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  const [lhs] = item.split('=');
                  if (lhs) setExpr(lhs.trim());
                  setShowHist(false);
                }}
                className="w-full rounded-lg bg-white/5 px-2.5 py-2 text-right font-mono text-xs text-slate-200 hover:bg-white/10"
              >
                {item}
              </button>
            ))
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-end pb-2 text-right">
          {history[0] && <p className="mb-1 truncate font-mono text-[10px] text-slate-500">{history[0]}</p>}
          <p className="min-h-[24px] break-all font-mono text-base text-slate-300">{expr || '0'}</p>
          <p className="mt-1 truncate font-mono text-3xl font-bold text-emerald-400 tabular-nums">{result}</p>
        </div>
      )}

      <div className="space-y-1.5">
        <div className="grid grid-cols-4 gap-1.5">
          {(['√', 'x²', 'π'] as const).map((sk) => (
            <button
              key={sk}
              type="button"
              onClick={() => handleKey(sk)}
              className="rounded-xl bg-white/5 py-1.5 font-mono text-xs font-bold text-sky-300 hover:bg-white/10"
            >
              {sk}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowHist((v) => !v)}
            className="rounded-xl bg-white/5 py-1.5 font-mono text-[11px] font-bold text-slate-300 hover:bg-white/10"
          >
            Hist
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {keys.map((k) => {
            const isOp = ['÷', '×', '-', '+'].includes(k);
            const isEq = k === '=';
            return (
              <button
                key={k}
                type="button"
                onClick={() => handleKey(k)}
                className={`flex h-10 items-center justify-center rounded-2xl font-mono text-sm font-bold transition active:scale-95 ${
                  isEq
                    ? 'bg-emerald-600 text-white'
                    : isOp
                      ? 'bg-amber-500/20 text-amber-300'
                      : k === 'C'
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-white/10 text-white hover:bg-white/15'
                }`}
              >
                {k === 'DEL' ? <Delete className="h-4 w-4" /> : k}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* =========================== 10. CALENDAR APP =========================== */
const CalendarApp: React.FC<{
  state: AndroidSimulatorState;
  setState: React.Dispatch<React.SetStateAction<AndroidSimulatorState>>;
}> = ({ state, setState }) => {
  const isBn = state.settings.language === 'bn';
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [selectedDate, setSelectedDate] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  );
  const [titleInput, setTitleInput] = useState('');

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthLabel = new Date(year, month, 1).toLocaleDateString(isBn ? 'bn-BD' : 'en-US', {
    month: 'long',
    year: 'numeric',
  });
  const dayEvents = state.calendarEvents.filter((e) => e.dateStr === selectedDate);

  return (
    <div className="flex h-full flex-col bg-[#0B0E14] p-3 text-white">
      <div className="flex items-center justify-between pb-2">
        <button
          type="button"
          onClick={() => {
            if (month === 0) { setMonth(11); setYear((y) => y - 1); }
            else setMonth((m) => m - 1);
          }}
          className="rounded-lg bg-white/10 px-2 py-1 text-xs"
        >
          ◀
        </button>
        <span className="text-xs font-bold">{monthLabel}</span>
        <button
          type="button"
          onClick={() => {
            if (month === 11) { setMonth(0); setYear((y) => y + 1); }
            else setMonth((m) => m + 1);
          }}
          className="rounded-lg bg-white/10 px-2 py-1 text-xs"
        >
          ▶
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-slate-400">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <div key={i}>{d}</div>
        ))}
        {Array.from({ length: firstDay }, (_, i) => (
          <div key={`empty-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = i + 1;
          const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const hasEvt = state.calendarEvents.some((e) => e.dateStr === dateStr);
          const active = selectedDate === dateStr;
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDate(dateStr)}
              className={`relative flex h-7 items-center justify-center rounded-lg text-[11px] font-semibold ${
                active ? 'bg-blue-600 text-white' : 'hover:bg-white/10 text-slate-200'
              }`}
            >
              {day}
              {hasEvt && <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-emerald-400" />}
            </button>
          );
        })}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!titleInput.trim()) return;
          setState((prev) => ({
            ...prev,
            calendarEvents: [
              ...prev.calendarEvents,
              {
                id: `ev-${Date.now()}`,
                dateStr: selectedDate,
                title: titleInput.trim(),
                time: '12:00',
                color: '#10A37F',
              },
            ],
          }));
          setTitleInput('');
        }}
        className="mt-3 flex gap-1.5"
      >
        <input
          value={titleInput}
          onChange={(e) => setTitleInput(e.target.value)}
          placeholder={`${selectedDate} ${isBn ? 'ইভেন্ট যোগ করুন...' : 'Add event...'}`}
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs outline-none"
        />
        <button type="submit" className="rounded-lg bg-blue-600 px-2.5 text-xs font-bold">
          +
        </button>
      </form>

      <div className="mt-2.5 flex-1 space-y-1.5 overflow-y-auto">
        {dayEvents.length === 0 ? (
          <p className="text-center text-[11px] text-slate-500">
            {isBn ? 'এই তারিখে কোনো ইভেন্ট নেই' : 'No events for selected date'}
          </p>
        ) : (
          dayEvents.map((ev) => (
            <div key={ev.id} className="flex items-center justify-between rounded-xl bg-white/5 px-2.5 py-2 text-xs">
              <span className="truncate font-medium">{ev.title}</span>
              <button
                type="button"
                onClick={() =>
                  setState((prev) => ({
                    ...prev,
                    calendarEvents: prev.calendarEvents.filter((x) => x.id !== ev.id),
                  }))
                }
                className="text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

/* =========================== 11. CLOCK APP =========================== */
const ClockApp: React.FC<{
  state: AndroidSimulatorState;
  setState: React.Dispatch<React.SetStateAction<AndroidSimulatorState>>;
}> = ({ state, setState }) => {
  const isBn = state.settings.language === 'bn';
  const [tab, setTab] = useState<'alarm' | 'clock' | 'stopwatch' | 'timer'>('alarm');
  const [swMs, setSwMs] = useState(0);
  const [swRunning, setSwRunning] = useState(false);
  const [timerSec, setTimerSec] = useState(60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [newAlarmTime, setNewAlarmTime] = useState('07:30');

  useEffect(() => {
    if (!swRunning) return;
    const id = window.setInterval(() => setSwMs((m) => m + 100), 100);
    return () => window.clearInterval(id);
  }, [swRunning]);

  useEffect(() => {
    if (!timerRunning || timerSec <= 0) {
      if (timerSec <= 0) setTimerRunning(false);
      return;
    }
    const id = window.setInterval(() => setTimerSec((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerSec]);

  return (
    <div className="flex h-full flex-col bg-[#080B11] text-white">
      <div className="grid grid-cols-4 border-b border-white/10 p-1 text-[10px] font-semibold">
        {(['alarm', 'clock', 'stopwatch', 'timer'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-lg py-1.5 capitalize ${tab === t ? 'bg-sky-600 text-white' : 'text-slate-400'}`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {tab === 'alarm' && (
          <div className="space-y-2.5">
            <div className="flex gap-1.5">
              <input
                type="time"
                value={newAlarmTime}
                onChange={(e) => setNewAlarmTime(e.target.value)}
                className="flex-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                onClick={() =>
                  setState((prev) => ({
                    ...prev,
                    alarms: [
                      {
                        id: `al-${Date.now()}`,
                        time24: newAlarmTime,
                        label: isBn ? 'নতুন অ্যালার্ম' : 'Alarm',
                        enabled: true,
                        days: ['Everyday'],
                      },
                      ...prev.alarms,
                    ],
                  }))
                }
                className="rounded-lg bg-sky-600 px-3 text-xs font-bold"
              >
                + Add
              </button>
            </div>
            {state.alarms.map((al) => (
              <div key={al.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-3">
                <div>
                  <p className="font-mono text-lg font-bold">{al.time24}</p>
                  <p className="text-[10px] text-slate-400">{al.label}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setState((prev) => ({
                      ...prev,
                      alarms: prev.alarms.map((x) => (x.id === al.id ? { ...x, enabled: !x.enabled } : x)),
                    }))
                  }
                  className={`h-6 w-11 rounded-full p-0.5 transition ${al.enabled ? 'bg-emerald-500' : 'bg-slate-700'}`}
                >
                  <div className={`h-5 w-5 rounded-full bg-white transition ${al.enabled ? 'translate-x-5' : 'translate-x-0'}`} />
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'clock' && (
          <div className="space-y-2.5">
            <div className="rounded-2xl bg-white/5 p-4 text-center">
              <p className="font-mono text-3xl font-bold tabular-nums">
                {new Date().toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: state.settings.timeFormat === '12h',
                })}
              </p>
              <p className="mt-1 text-xs text-slate-400">Dhaka · GMT+6</p>
            </div>
            {[
              { city: 'London', tz: 'Europe/London' },
              { city: 'New York', tz: 'America/New_York' },
              { city: 'Tokyo', tz: 'Asia/Tokyo' },
            ].map((w) => (
              <div key={w.city} className="flex items-center justify-between rounded-xl bg-white/5 px-3 py-2.5 text-xs">
                <span className="font-semibold">{w.city}</span>
                <span className="font-mono text-slate-300">
                  {new Date().toLocaleTimeString([], {
                    timeZone: w.tz,
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: state.settings.timeFormat === '12h',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}

        {tab === 'stopwatch' && (
          <div className="flex h-full flex-col items-center justify-center gap-4">
            <p className="font-mono text-4xl font-bold tabular-nums text-sky-400">
              {String(Math.floor(swMs / 60000)).padStart(2, '0')}:
              {String(Math.floor((swMs % 60000) / 1000)).padStart(2, '0')}.
              {Math.floor((swMs % 1000) / 100)}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSwRunning((r) => !r)}
                className="rounded-xl bg-sky-600 px-5 py-2 text-xs font-bold"
              >
                {swRunning ? 'Pause' : 'Start'}
              </button>
              <button
                type="button"
                onClick={() => { setSwRunning(false); setSwMs(0); }}
                className="rounded-xl bg-white/10 px-4 py-2 text-xs font-bold"
              >
                Reset
              </button>
            </div>
          </div>
        )}

        {tab === 'timer' && (
          <div className="flex h-full flex-col items-center justify-center gap-4">
            <p className="font-mono text-4xl font-bold tabular-nums text-emerald-400">
              {String(Math.floor(timerSec / 60)).padStart(2, '0')}:{String(timerSec % 60).padStart(2, '0')}
            </p>
            <div className="flex gap-2">
              {[60, 300, 600].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => { setTimerRunning(false); setTimerSec(s); }}
                  className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px]"
                >
                  {s / 60}m
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="rounded-xl bg-emerald-600 px-6 py-2 text-xs font-bold"
            >
              {timerRunning ? 'Pause' : 'Start'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/* =========================== 12. SETTINGS APP (ALL 11 SECTIONS) =========================== */
type SettingsSection =
  | 'menu'
  | 'display'
  | 'wallpaper'
  | 'sound'
  | 'notifications'
  | 'applications'
  | 'storage'
  | 'battery'
  | 'security'
  | 'language'
  | 'datetime'
  | 'about';

const SettingsApp: React.FC<{
  state: AndroidSimulatorState;
  updateSettings: (patch: Partial<SimSettings>) => void;
  setWallpaper: (wp: WallpaperPresetId) => void;
  openGeneratedApp: (app: InstalledGeneratedApp) => void;
  uninstallApp: (appId: string) => void;
  clearAppStorage: (appId: string) => void;
  clearNotifications: () => void;
  resetAllSimulatorData: () => void;
  registerBackHandler: (fn: (() => boolean) | null) => void;
}> = ({
  state,
  updateSettings,
  setWallpaper,
  openGeneratedApp,
  uninstallApp,
  clearAppStorage,
  clearNotifications,
  resetAllSimulatorData,
  registerBackHandler,
}) => {
  const isBn = state.settings.language === 'bn';
  const [section, setSection] = useState<SettingsSection>('menu');
  const [pinDraft, setPinDraft] = useState(state.settings.pinCode || '1234');

  useEffect(() => {
    registerBackHandler(() => {
      if (section !== 'menu') {
        setSection('menu');
        return true;
      }
      return false;
    });
    return () => registerBackHandler(null);
  }, [section, registerBackHandler]);

  const sections: Array<{ id: SettingsSection; labelBn: string; labelEn: string; sub: string; icon: React.ReactNode }> = [
    { id: 'display', labelBn: 'ডিসপ্লে (Display)', labelEn: 'Display', sub: `${state.settings.brightness}% brightness`, icon: <Moon className="h-4 w-4 text-sky-400" /> },
    { id: 'wallpaper', labelBn: 'ওয়ালপেপার (Wallpaper)', labelEn: 'Wallpaper', sub: state.settings.wallpaper, icon: <Palette className="h-4 w-4 text-emerald-400" /> },
    { id: 'sound', labelBn: 'সাউন্ড ও ভাইব্রেশন', labelEn: 'Sound & Vibration', sub: state.settings.soundMode, icon: <Volume2 className="h-4 w-4 text-indigo-400" /> },
    { id: 'notifications', labelBn: 'নোটিফিকেশন', labelEn: 'Notifications', sub: `${state.notifications.length} active`, icon: <Bell className="h-4 w-4 text-amber-400" /> },
    { id: 'applications', labelBn: 'অ্যাপ্লিকেশন ও আনইনস্টল', labelEn: 'Applications', sub: `${state.installedApps.length} installed`, icon: <Smartphone className="h-4 w-4 text-pink-400" /> },
    { id: 'storage', labelBn: 'স্টোরেজ (Storage)', labelEn: 'Storage', sub: '128 GB internal', icon: <HardDrive className="h-4 w-4 text-cyan-400" /> },
    { id: 'battery', labelBn: 'ব্যাটারি (Battery)', labelEn: 'Battery', sub: `${state.settings.batteryPercent}%`, icon: <BatteryCharging className="h-4 w-4 text-emerald-400" /> },
    { id: 'security', labelBn: 'সিকিউরিটি ও লক স্ক্রিন', labelEn: 'Security & Lock', sub: state.settings.pinEnabled ? 'PIN Active' : 'Swipe', icon: <Shield className="h-4 w-4 text-rose-400" /> },
    { id: 'language', labelBn: 'ভাষা (Language)', labelEn: 'Language', sub: state.settings.language === 'bn' ? 'বাংলা' : 'English', icon: <Languages className="h-4 w-4 text-violet-400" /> },
    { id: 'datetime', labelBn: 'তারিখ ও সময় (Date & Time)', labelEn: 'Date and Time', sub: state.settings.timeFormat, icon: <ClockIcon className="h-4 w-4 text-teal-400" /> },
    { id: 'about', labelBn: 'ফোন সম্পর্কে (About Phone)', labelEn: 'About Phone', sub: 'Android 14 · Mafia OS', icon: <Info className="h-4 w-4 text-slate-300" /> },
  ];

  if (section === 'menu') {
    return (
      <div className="flex h-full flex-col bg-[#080B11] text-white">
        <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5">
          <SettingsIcon className="h-4 w-4 text-sky-400" />
          <span className="font-display text-sm font-bold">{isBn ? 'অ্যান্ড্রয়েড সেটিংস' : 'Settings'}</span>
        </div>
        <div className="flex-1 divide-y divide-white/5 overflow-y-auto">
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-white/5"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/5">{s.icon}</div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold">{isBn ? s.labelBn : s.labelEn}</p>
                <p className="text-[10px] capitalize text-slate-400">{s.sub}</p>
              </div>
              <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[#080B11] text-white">
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5">
        <button type="button" onClick={() => setSection('menu')} className="rounded-lg p-1 hover:bg-white/10">
          <ArrowLeft className="h-4 w-4" />
        </button>
        <span className="text-xs font-bold capitalize">
          {isBn ? sections.find((x) => x.id === section)?.labelBn : sections.find((x) => x.id === section)?.labelEn}
        </span>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3 text-xs">
        {section === 'display' && (
          <>
            <div className="rounded-xl bg-white/5 p-3">
              <div className="mb-2 flex justify-between">
                <span>{isBn ? 'ব্রাইটনেস' : 'Screen Brightness'}</span>
                <span className="font-mono text-emerald-400">{state.settings.brightness}%</span>
              </div>
              <input
                type="range"
                min={30}
                max={100}
                value={state.settings.brightness}
                onChange={(e) => updateSettings({ brightness: Number(e.target.value) })}
                className="w-full accent-emerald-500"
              />
            </div>
            <div className="flex items-center justify-between rounded-xl bg-white/5 p-3">
              <span>{isBn ? 'ডার্ক থিম' : 'Dark Theme'}</span>
              <button
                type="button"
                onClick={() => updateSettings({ darkTheme: !state.settings.darkTheme })}
                className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                  state.settings.darkTheme ? 'bg-emerald-600' : 'bg-slate-700'
                }`}
              >
                {state.settings.darkTheme ? 'ON' : 'OFF'}
              </button>
            </div>
          </>
        )}

        {section === 'wallpaper' && (
          <div className="grid grid-cols-2 gap-2.5">
            {WALLPAPER_PRESETS.map((wp) => {
              const active = state.settings.wallpaper === wp.id;
              return (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() => setWallpaper(wp.id)}
                  className={`overflow-hidden rounded-xl border text-left ${
                    active ? 'border-emerald-400 ring-1 ring-emerald-400' : 'border-white/15'
                  }`}
                >
                  <div className="h-20 w-full" style={{ background: wp.cssBackground }} />
                  <div className="bg-black/80 px-2 py-1.5 text-[10px] font-semibold">
                    {isBn ? wp.nameBn : wp.nameEn}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {section === 'sound' && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1.5">
              {(['sound', 'vibrate', 'silent'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => updateSettings({ soundMode: m })}
                  className={`rounded-xl py-2 text-[11px] font-bold capitalize ${
                    state.settings.soundMode === m ? 'bg-indigo-600 text-white' : 'bg-white/5 text-slate-300'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="rounded-xl bg-white/5 p-3">
              <div className="mb-1 flex justify-between">
                <span>{isBn ? 'মিডিয়া ভলিউম' : 'Media Volume'}</span>
                <span className="font-mono">{state.settings.volumeLevel}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={state.settings.volumeLevel}
                onChange={(e) => updateSettings({ volumeLevel: Number(e.target.value) })}
                className="w-full accent-indigo-500"
              />
            </div>
            <div className="flex items-center justify-between rounded-xl bg-white/5 p-3">
              <span>{isBn ? 'ডু নট ডিস্টার্ব (DND)' : 'Do Not Disturb'}</span>
              <button
                type="button"
                onClick={() => updateSettings({ dndEnabled: !state.settings.dndEnabled })}
                className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                  state.settings.dndEnabled ? 'bg-rose-600' : 'bg-slate-700'
                }`}
              >
                {state.settings.dndEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
        )}

        {section === 'notifications' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between rounded-xl bg-white/5 p-3">
              <span>{isBn ? 'নোটিফিকেশন সচল' : 'Allow Notifications'}</span>
              <button
                type="button"
                onClick={() => updateSettings({ notificationsEnabled: !state.settings.notificationsEnabled })}
                className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                  state.settings.notificationsEnabled ? 'bg-emerald-600' : 'bg-slate-700'
                }`}
              >
                {state.settings.notificationsEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <button
              type="button"
              onClick={clearNotifications}
              className="w-full rounded-xl border border-white/15 bg-white/5 py-2 text-xs font-semibold"
            >
              {isBn ? 'সব নোটিফিকেশন পরিষ্কার করুন' : 'Clear Active Notifications'}
            </button>
            <p className="pt-1 text-[11px] font-semibold text-slate-400">
              {isBn ? 'নোটিফিকেশন ইতিহাস' : 'History'} ({state.notificationHistory.length})
            </p>
            {state.notificationHistory.slice(0, 8).map((n) => (
              <div key={n.id} className="rounded-xl bg-white/5 p-2.5 text-[11px]">
                <p className="font-bold text-slate-200">{n.appName}: {n.title}</p>
                <p className="text-slate-400">{n.body}</p>
              </div>
            ))}
          </div>
        )}

        {section === 'applications' && (
          <div className="space-y-2.5">
            <p className="text-[11px] text-slate-400">
              {isBn
                ? 'AI বিল্ডার থেকে ইনস্টল করা অ্যাপসমূহ এখানে আলাদা স্যান্ডবক্স ডাটা সহ সংরক্ষিত থাকে।'
                : 'Installed AI apps run in isolated storage sandboxes.'}
            </p>
            {state.installedApps.length === 0 ? (
              <div className="rounded-xl bg-white/5 p-4 text-center text-slate-400">
                {isBn ? 'কোনো কাস্টম অ্যাপ ইনস্টল করা নেই' : 'No custom apps installed'}
              </div>
            ) : (
              state.installedApps.map((app) => (
                <div key={app.id} className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-2.5">
                  <div className="flex items-center gap-2.5">
                    <GeneratedAppBadge
                      name={app.name}
                      iconColor={app.iconColor}
                      iconSymbol={app.iconSymbol}
                      iconSvgDataUrl={app.iconSvgDataUrl}
                      sizeClass="h-9 w-9 rounded-xl"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{app.name}</p>
                      <p className="truncate font-mono text-[10px] text-slate-400">{app.packageName}</p>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => openGeneratedApp(app)}
                      className="flex-1 rounded-lg bg-emerald-600 py-1 text-[11px] font-semibold"
                    >
                      {isBn ? 'খুলুন' : 'Open'}
                    </button>
                    <button
                      type="button"
                      onClick={() => clearAppStorage(app.id)}
                      className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px]"
                    >
                      {isBn ? 'ডাটা মুছুন' : 'Clear Data'}
                    </button>
                    <button
                      type="button"
                      onClick={() => uninstallApp(app.id)}
                      className="rounded-lg bg-red-950/70 px-2.5 py-1 text-[11px] text-red-400"
                    >
                      {isBn ? 'আনইনস্টল' : 'Uninstall'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {section === 'storage' && (
          <div className="space-y-2.5">
            <div className="rounded-xl bg-white/5 p-3">
              <p className="font-mono text-lg font-bold text-cyan-400">24.6 GB / 128 GB</p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                <div className="h-full w-1/5 bg-cyan-400" />
              </div>
            </div>
            <div className="flex justify-between rounded-xl bg-white/5 p-3">
              <span>{isBn ? 'ইনস্টল্ড অ্যাপ' : 'Installed Apps'}</span>
              <span className="font-mono">{state.installedApps.length} apps</span>
            </div>
            <div className="flex justify-between rounded-xl bg-white/5 p-3">
              <span>{isBn ? 'গ্যালারি ও ছবি' : 'Photos & Media'}</span>
              <span className="font-mono">{state.photos.length} items</span>
            </div>
            <div className="flex justify-between rounded-xl bg-white/5 p-3">
              <span>{isBn ? 'ডকুমেন্ট ও ফাইল' : 'Files'}</span>
              <span className="font-mono">{state.files.length} items</span>
            </div>
          </div>
        )}

        {section === 'battery' && (
          <div className="space-y-3">
            <div className="rounded-xl bg-white/5 p-3 text-center">
              <p className="font-mono text-3xl font-bold text-emerald-400">{state.settings.batteryPercent}%</p>
              <p className="text-[11px] text-slate-400">Fast Charging · ~1d 4h left</p>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-white/5 p-3">
              <span>{isBn ? 'ব্যাটারি সেভার' : 'Battery Saver'}</span>
              <button
                type="button"
                onClick={() => updateSettings({ batterySaver: !state.settings.batterySaver })}
                className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                  state.settings.batterySaver ? 'bg-amber-600' : 'bg-slate-700'
                }`}
              >
                {state.settings.batterySaver ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
        )}

        {section === 'security' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between rounded-xl bg-white/5 p-3">
              <span>{isBn ? 'লক স্ক্রিন সক্রিয়' : 'Lock Screen'}</span>
              <button
                type="button"
                onClick={() => updateSettings({ lockScreenEnabled: !state.settings.lockScreenEnabled })}
                className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                  state.settings.lockScreenEnabled ? 'bg-emerald-600' : 'bg-slate-700'
                }`}
              >
                {state.settings.lockScreenEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-white/5 p-3">
              <span>{isBn ? 'PIN লক' : 'PIN Unlock'}</span>
              <button
                type="button"
                onClick={() => updateSettings({ pinEnabled: !state.settings.pinEnabled })}
                className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                  state.settings.pinEnabled ? 'bg-emerald-600' : 'bg-slate-700'
                }`}
              >
                {state.settings.pinEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-white/5 p-3">
              <input
                maxLength={6}
                value={pinDraft}
                onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, ''))}
                placeholder="1234"
                className="w-24 rounded-lg border border-white/15 bg-black px-2.5 py-1 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (pinDraft.length >= 4) updateSettings({ pinCode: pinDraft, pinEnabled: true });
                }}
                className="rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-bold"
              >
                {isBn ? 'PIN সেভ' : 'Set PIN'}
              </button>
            </div>
          </div>
        )}

        {section === 'language' && (
          <div className="space-y-2">
            {([
              { id: 'bn', label: 'বাংলা (Bengali)' },
              { id: 'en', label: 'English (United States)' },
            ] as const).map((lang) => (
              <button
                key={lang.id}
                type="button"
                onClick={() => updateSettings({ language: lang.id })}
                className={`flex w-full items-center justify-between rounded-xl p-3 ${
                  state.settings.language === lang.id ? 'bg-emerald-600 text-white' : 'bg-white/5'
                }`}
              >
                <span>{lang.label}</span>
                {state.settings.language === lang.id && <Check className="h-4 w-4" />}
              </button>
            ))}
          </div>
        )}

        {section === 'datetime' && (
          <div className="space-y-2">
            {(['12h', '24h'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => updateSettings({ timeFormat: fmt })}
                className={`flex w-full items-center justify-between rounded-xl p-3 ${
                  state.settings.timeFormat === fmt ? 'bg-emerald-600 text-white' : 'bg-white/5'
                }`}
              >
                <span>{fmt === '12h' ? '12-hour (AM/PM)' : '24-hour format'}</span>
                {state.settings.timeFormat === fmt && <Check className="h-4 w-4" />}
              </button>
            ))}
          </div>
        )}

        {section === 'about' && (
          <div className="space-y-2">
            <div className="rounded-xl bg-white/5 p-3 space-y-1.5">
              <p className="font-bold text-emerald-400">Mafia Studio Android 14 Pro</p>
              <p className="text-[11px] text-slate-300">OS Build: ANDROID-SIM-14.2-DARK</p>
              <p className="text-[11px] text-slate-300">Sandbox: Isolated Per-App Local Namespace</p>
            </div>
            <button
              type="button"
              onClick={resetAllSimulatorData}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-red-950/70 py-2.5 text-xs font-bold text-red-400"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isBn ? 'ফোন সিমুলেটর রিসেট করুন' : 'Reset Phone Simulator'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/* =========================== 13. FILES APP =========================== */
const FilesApp: React.FC<{
  state: AndroidSimulatorState;
  deleteFile: (id: string) => void;
  registerBackHandler: (fn: (() => boolean) | null) => void;
}> = ({ state, deleteFile, registerBackHandler }) => {
  const isBn = state.settings.language === 'bn';
  const [folder, setFolder] = useState<'All' | 'Apps' | 'DCIM' | 'Documents'>('All');
  const [selectedFile, setSelectedFile] = useState<SimFileItem | null>(null);

  useEffect(() => {
    registerBackHandler(() => {
      if (selectedFile) {
        setSelectedFile(null);
        return true;
      }
      return false;
    });
    return () => registerBackHandler(null);
  }, [selectedFile, registerBackHandler]);

  const list = state.files.filter((f) => folder === 'All' || f.folder === folder);

  if (selectedFile) {
    return (
      <div className="flex h-full flex-col bg-[#080B11] text-white">
        <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
          <button type="button" onClick={() => setSelectedFile(null)} className="rounded-lg p-1 hover:bg-white/10">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <span className="truncate font-mono text-xs font-semibold">{selectedFile.name}</span>
          <button
            type="button"
            onClick={() => {
              deleteFile(selectedFile.id);
              setSelectedFile(null);
            }}
            className="text-red-400"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          {selectedFile.dataUrl ? (
            <img src={selectedFile.dataUrl} alt={selectedFile.name} className="w-full rounded-xl object-contain" />
          ) : (
            <pre className="whitespace-pre-wrap rounded-xl bg-white/5 p-3 font-mono text-[11px] text-slate-200">
              {selectedFile.previewText || selectedFile.name}
            </pre>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[#080B11] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <Folder className="h-4 w-4 text-amber-400" />
          <span className="font-display text-sm font-bold">{isBn ? 'ফাইল ম্যানেজার' : 'Files'}</span>
        </div>
        <span className="text-[10px] text-slate-400">{list.length} files</span>
      </div>

      <div className="flex gap-1 border-b border-white/10 px-2.5 py-2">
        {(['All', 'Apps', 'DCIM', 'Documents'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFolder(cat)}
            className={`rounded-lg px-2 py-1 text-[10px] font-semibold ${
              folder === cat ? 'bg-amber-500 text-black' : 'bg-white/10 text-slate-300'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="flex-1 divide-y divide-white/5 overflow-y-auto">
        {list.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setSelectedFile(f)}
            className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left hover:bg-white/5"
          >
            <FileText className="h-4 w-4 shrink-0 text-amber-400" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-xs font-semibold">{f.name}</p>
              <p className="text-[10px] text-slate-400">
                {f.folder} · {f.sizeLabel}
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};

/* =========================== 14. PHONE APP =========================== */
const PhoneApp: React.FC<{
  state: AndroidSimulatorState;
  setState: React.Dispatch<React.SetStateAction<AndroidSimulatorState>>;
  registerBackHandler: (fn: (() => boolean) | null) => void;
  pendingDialTarget?: { name: string; phone: string } | null;
  onConsumeDialTarget?: () => void;
}> = ({ state, setState, registerBackHandler, pendingDialTarget, onConsumeDialTarget }) => {
  const isBn = state.settings.language === 'bn';
  const [tab, setTab] = useState<'keypad' | 'recents' | 'contacts'>('keypad');
  const [dialNum, setDialNum] = useState('');
  const [activeCall, setActiveCall] = useState<{ name: string; phone: string; sec: number } | null>(null);
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(false);

  useEffect(() => {
    if (pendingDialTarget?.phone) {
      setActiveCall({ name: pendingDialTarget.name || pendingDialTarget.phone, phone: pendingDialTarget.phone, sec: 0 });
      setMuted(false);
      setSpeakerOn(false);
      onConsumeDialTarget?.();
    }
  }, [pendingDialTarget, onConsumeDialTarget]);

  useEffect(() => {
    registerBackHandler(() => {
      if (activeCall) {
        setActiveCall(null);
        return true;
      }
      return false;
    });
    return () => registerBackHandler(null);
  }, [activeCall, registerBackHandler]);

  useEffect(() => {
    if (!activeCall) return;
    const id = window.setInterval(() => setActiveCall((c) => (c ? { ...c, sec: c.sec + 1 } : null)), 1000);
    return () => window.clearInterval(id);
  }, [activeCall]);

  const startCall = (name: string, phone: string) => {
    if (!phone.trim()) return;
    setMuted(false);
    setSpeakerOn(false);
    setActiveCall({ name: name || phone, phone, sec: 0 });
  };

  const endCall = () => {
    if (!activeCall) return;
    setState((prev) => ({
      ...prev,
      callLogs: [
        {
          id: `cl-${Date.now()}`,
          name: activeCall.name,
          phone: activeCall.phone,
          type: 'outgoing' as const,
          durationSec: activeCall.sec,
          timestamp: Date.now(),
        },
        ...prev.callLogs,
      ].slice(0, 20),
    }));
    setActiveCall(null);
  };

  if (activeCall) {
    return (
      <div className="flex h-full flex-col items-center justify-between bg-gradient-to-b from-emerald-950 via-[#071311] to-black p-6 text-white">
        <div className="pt-4 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600/30 text-2xl font-bold text-emerald-300">
            {activeCall.name.slice(0, 1)}
          </div>
          <p className="mt-3 text-base font-bold">{activeCall.name}</p>
          <p className="font-mono text-xs text-emerald-300">{activeCall.phone}</p>
          <p className="mt-2 font-mono text-sm text-slate-300">
            {activeCall.sec < 2
              ? isBn ? 'কল সংযোগ হচ্ছে...' : 'Connecting...'
              : `${String(Math.floor(activeCall.sec / 60)).padStart(2, '0')}:${String(activeCall.sec % 60).padStart(2, '0')}`}
          </p>
        </div>

        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className={`flex h-12 w-12 items-center justify-center rounded-full ${muted ? 'bg-white text-black' : 'bg-white/15'}`}
            title="Mute"
          >
            {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={endCall}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600 text-white shadow-lg"
            title="End Call"
          >
            <PhoneOff className="h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={() => setSpeakerOn((s) => !s)}
            className={`flex h-12 w-12 items-center justify-center rounded-full ${speakerOn ? 'bg-emerald-500 text-black' : 'bg-white/15'}`}
            title="Speaker"
          >
            <Speaker className="h-5 w-5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[#080B11] text-white">
      <div className="grid grid-cols-3 border-b border-white/10 p-1 text-[11px] font-semibold">
        {(['keypad', 'recents', 'contacts'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-lg py-1.5 capitalize ${tab === t ? 'bg-emerald-600 text-white' : 'text-slate-400'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'keypad' && (
        <div className="flex flex-1 flex-col justify-between p-3">
          <div className="flex items-center justify-between border-b border-white/10 py-3">
            <span className="flex-1 text-center font-mono text-xl font-bold tracking-wider">
              {dialNum || (isBn ? 'নম্বর লিখুন' : 'Enter number')}
            </span>
            {dialNum && (
              <button type="button" onClick={() => setDialNum((d) => d.slice(0, -1))} className="p-1 text-slate-400">
                <Delete className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  playDtmfTone(n, state.settings.soundMode === 'sound');
                  setDialNum((d) => d + n);
                }}
                className="flex h-11 items-center justify-center rounded-2xl bg-white/10 font-mono text-base font-bold active:bg-white/20"
              >
                {n}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => startCall(dialNum, dialNum)}
            className="mx-auto flex h-12 w-36 items-center justify-center gap-2 rounded-full bg-emerald-600 font-bold text-white shadow-lg"
          >
            <PhoneCall className="h-4 w-4" />
            <span className="text-xs">{isBn ? 'কল করুন' : 'Call'}</span>
          </button>
        </div>
      )}

      {tab === 'recents' && (
        <div className="flex-1 divide-y divide-white/5 overflow-y-auto">
          {state.callLogs.map((cl) => (
            <button
              key={cl.id}
              type="button"
              onClick={() => startCall(cl.name, cl.phone)}
              className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-white/5"
            >
              <div>
                <p className="text-xs font-bold">{cl.name}</p>
                <p className="font-mono text-[10px] text-slate-400">{cl.phone} · {cl.type}</p>
              </div>
              <Phone className="h-4 w-4 text-emerald-400" />
            </button>
          ))}
        </div>
      )}

      {tab === 'contacts' && (
        <div className="flex-1 divide-y divide-white/5 overflow-y-auto">
          {state.contacts.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => startCall(c.name, c.phone)}
              className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-white/5"
            >
              <div>
                <p className="text-xs font-bold">{c.name}</p>
                <p className="font-mono text-[10px] text-slate-400">{c.phone}</p>
              </div>
              <Phone className="h-4 w-4 text-emerald-400" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/* =========================== 15. MESSAGES APP =========================== */
const MessagesApp: React.FC<{
  state: AndroidSimulatorState;
  setState: React.Dispatch<React.SetStateAction<AndroidSimulatorState>>;
  registerBackHandler: (fn: (() => boolean) | null) => void;
  pendingSmsTarget?: { name: string; phone: string } | null;
  onConsumeSmsTarget?: () => void;
}> = ({ state, setState, registerBackHandler, pendingSmsTarget, onConsumeSmsTarget }) => {
  const isBn = state.settings.language === 'bn';
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [composingNew, setComposingNew] = useState(false);
  const [newRecipient, setNewRecipient] = useState('');
  const [draft, setDraft] = useState('');

  const openOrCreateThread = (name: string, phone: string) => {
    const existing = state.smsThreads.find((t) => t.phone === phone || t.contactName === name);
    if (existing) {
      setActiveThreadId(existing.id);
      return;
    }
    const id = `sms-${Date.now()}`;
    setState((prev) => ({
      ...prev,
      smsThreads: [{ id, contactName: name || phone, phone, messages: [] }, ...prev.smsThreads],
    }));
    setActiveThreadId(id);
  };

  useEffect(() => {
    if (pendingSmsTarget?.phone) {
      openOrCreateThread(pendingSmsTarget.name, pendingSmsTarget.phone);
      setComposingNew(false);
      onConsumeSmsTarget?.();
    }
  }, [pendingSmsTarget, onConsumeSmsTarget]);

  useEffect(() => {
    registerBackHandler(() => {
      if (composingNew) {
        setComposingNew(false);
        return true;
      }
      if (activeThreadId) {
        setActiveThreadId(null);
        return true;
      }
      return false;
    });
    return () => registerBackHandler(null);
  }, [activeThreadId, composingNew, registerBackHandler]);

  const sendMessageToThread = (threadId: string, text: string) => {
    setState((prev) => ({
      ...prev,
      smsThreads: prev.smsThreads.map((t) =>
        t.id === threadId
          ? {
              ...t,
              messages: [
                ...t.messages,
                { id: `msg-${Date.now()}`, sender: 'me', text, timestamp: Date.now() },
              ],
            }
          : t
      ),
    }));
    window.setTimeout(() => {
      setState((prev) => ({
        ...prev,
        smsThreads: prev.smsThreads.map((t) =>
          t.id === threadId
            ? {
                ...t,
                messages: [
                  ...t.messages,
                  {
                    id: `msg-rep-${Date.now()}`,
                    sender: 'them',
                    text: isBn ? 'জি ঠিক আছে, মেসেজ পেয়েছি 👍' : 'Got it, thanks! 👍',
                    timestamp: Date.now(),
                  },
                ],
              }
            : t
        ),
      }));
    }, 850);
  };

  const thread = state.smsThreads.find((t) => t.id === activeThreadId);
  if (thread) {
    return (
      <div className="flex h-full flex-col bg-[#080B11] text-white">
        <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5">
          <button type="button" onClick={() => setActiveThreadId(null)} className="rounded-lg p-1 hover:bg-white/10">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <p className="text-xs font-bold">{thread.contactName}</p>
            <p className="font-mono text-[10px] text-slate-400">{thread.phone}</p>
          </div>
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {thread.messages.map((m) => (
            <div
              key={m.id}
              className={`max-w-[82%] rounded-2xl px-3 py-2 text-xs ${
                m.sender === 'me' ? 'ml-auto bg-blue-600 text-white' : 'bg-white/10 text-slate-100'
              }`}
            >
              {m.text}
            </div>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            sendMessageToThread(thread.id, draft.trim());
            setDraft('');
          }}
          className="flex gap-1.5 border-t border-white/10 p-2"
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={isBn ? 'মেসেজ লিখুন...' : 'Text message...'}
            className="min-w-0 flex-1 rounded-full bg-white/10 px-3 py-1.5 text-xs outline-none"
          />
          <button type="submit" className="rounded-full bg-blue-600 p-2 text-white">
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[#080B11] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-blue-400" />
          <span className="font-display text-sm font-bold">{isBn ? 'মেসেজ' : 'Messages'}</span>
        </div>
        <button
          type="button"
          onClick={() => setComposingNew((v) => !v)}
          className="flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-bold"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{isBn ? 'নতুন' : 'New'}</span>
        </button>
      </div>

      {composingNew ? (
        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newRecipient.trim()) return;
              openOrCreateThread(newRecipient.trim(), newRecipient.trim());
              setNewRecipient('');
              setComposingNew(false);
            }}
            className="flex gap-1.5"
          >
            <input
              value={newRecipient}
              onChange={(e) => setNewRecipient(e.target.value)}
              placeholder={isBn ? 'নম্বর লিখুন (+880...)' : 'Type phone number...'}
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <button type="submit" className="rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold">
              {isBn ? 'শুরু' : 'Start'}
            </button>
          </form>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {isBn ? 'কনট্যাক্টস' : 'Contacts'}
          </p>
          <div className="space-y-1.5">
            {state.contacts.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  openOrCreateThread(c.name, c.phone);
                  setComposingNew(false);
                }}
                className="flex w-full items-center justify-between rounded-xl bg-white/5 px-3 py-2 text-left hover:bg-white/10"
              >
                <span className="text-xs font-bold">{c.name}</span>
                <span className="font-mono text-[10px] text-slate-400">{c.phone}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex-1 divide-y divide-white/5 overflow-y-auto">
          {state.smsThreads.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveThreadId(t.id)}
              className="flex w-full items-center gap-2.5 px-3 py-3 text-left hover:bg-white/5"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600/30 text-xs font-bold text-blue-300">
                {t.contactName.slice(0, 1)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold">{t.contactName}</p>
                <p className="truncate text-[11px] text-slate-400">
                  {t.messages[t.messages.length - 1]?.text || ''}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/* =========================== 16. CONTACTS APP =========================== */
const ContactsApp: React.FC<{
  state: AndroidSimulatorState;
  setState: React.Dispatch<React.SetStateAction<AndroidSimulatorState>>;
  openBuiltinApp: (id: BuiltinAppId) => void;
  registerBackHandler: (fn: (() => boolean) | null) => void;
  onCallContact?: (name: string, phone: string) => void;
  onMessageContact?: (name: string, phone: string) => void;
}> = ({ state, setState, openBuiltinApp, registerBackHandler, onCallContact, onMessageContact }) => {
  const isBn = state.settings.language === 'bn';
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => {
    registerBackHandler(() => {
      if (adding) {
        setAdding(false);
        return true;
      }
      return false;
    });
    return () => registerBackHandler(null);
  }, [adding, registerBackHandler]);

  const filtered = state.contacts.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.phone.includes(search)
  );

  return (
    <div className="flex h-full flex-col bg-[#080B11] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
        <span className="font-display text-sm font-bold">{isBn ? 'কনট্যাক্টস' : 'Contacts'}</span>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold"
        >
          <UserPlus className="h-3.5 w-3.5" />
          <span>{isBn ? 'নতুন' : 'Add'}</span>
        </button>
      </div>

      {adding ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || !phone.trim()) return;
            const entry: SimContact = {
              id: `c-${Date.now()}`,
              name: name.trim(),
              phone: phone.trim(),
              email: email.trim(),
              avatarColor: '#10A37F',
            };
            setState((prev) => ({ ...prev, contacts: [entry, ...prev.contacts] }));
            setName('');
            setPhone('');
            setEmail('');
            setAdding(false);
          }}
          className="space-y-2.5 p-3"
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={isBn ? 'নাম' : 'Full name'}
            className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs outline-none"
          />
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={isBn ? 'ফোন নম্বর' : 'Phone number'}
            className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs outline-none"
          />
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={isBn ? 'ইমেইল (ঐচ্ছিক)' : 'Email (optional)'}
            className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs outline-none"
          />
          <button type="submit" className="w-full rounded-xl bg-amber-600 py-2 text-xs font-bold">
            {isBn ? 'সেভ করুন' : 'Save Contact'}
          </button>
        </form>
      ) : (
        <>
          <div className="border-b border-white/10 px-3 py-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isBn ? 'কনট্যাক্ট খুঁজুন...' : 'Search contacts...'}
              className="w-full rounded-lg bg-white/10 px-2.5 py-1.5 text-xs outline-none"
            />
          </div>
          <div className="flex-1 divide-y divide-white/5 overflow-y-auto">
            {filtered.map((c) => (
              <div key={c.id} className="flex items-center gap-2 px-3 py-2.5">
                <div
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                  style={{ backgroundColor: c.avatarColor }}
                >
                  {c.name.slice(0, 1)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold">{c.name}</p>
                  <p className="truncate font-mono text-[10px] text-slate-400">{c.phone}</p>
                </div>
                <button
                  type="button"
                  onClick={() => (onCallContact ? onCallContact(c.name, c.phone) : openBuiltinApp('phone'))}
                  className="rounded-lg bg-emerald-600/20 p-1.5 text-emerald-400 hover:bg-emerald-600/35"
                  title="Call"
                >
                  <Phone className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => (onMessageContact ? onMessageContact(c.name, c.phone) : openBuiltinApp('messages'))}
                  className="rounded-lg bg-blue-600/20 p-1.5 text-blue-400 hover:bg-blue-600/35"
                  title="Message"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setState((prev) => ({ ...prev, contacts: prev.contacts.filter((x) => x.id !== c.id) }))}
                  className="rounded-lg bg-red-600/15 p-1.5 text-red-400 hover:bg-red-600/30"
                  title="Delete"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

/* =========================== ROUTER EXPORT =========================== */
export const BuiltInAndroidAppRenderer: React.FC<BuiltInAppHostProps> = (props) => {
  const isBn = props.state.settings.language === 'bn';
  switch (props.appId) {
    case 'youtube':
      return <YouTubeApp isBn={isBn} registerBackHandler={props.registerBackHandler} />;
    case 'chrome':
      return (
        <ChromeApp
          state={props.state}
          activeProject={props.activeProject}
          activeProjectPreviewHtml={props.activeProjectPreviewHtml}
          registerBackHandler={props.registerBackHandler}
        />
      );
    case 'gmail':
      return (
        <GmailApp
          state={props.state}
          setState={props.setState}
          registerBackHandler={props.registerBackHandler}
        />
      );
    case 'google':
      return (
        <GoogleApp
          state={props.state}
          openBuiltinApp={props.openBuiltinApp}
          registerBackHandler={props.registerBackHandler}
        />
      );
    case 'maps':
      return <MapsApp isBn={isBn} />;
    case 'playstore':
      return (
        <PlayStoreApp
          state={props.state}
          activeProject={props.activeProject}
          installProjectApp={props.installProjectApp}
          openGeneratedApp={props.openGeneratedApp}
          uninstallApp={props.uninstallApp}
          openBuiltinApp={props.openBuiltinApp}
        />
      );
    case 'camera':
      return (
        <CameraApp
          isBn={isBn}
          saveCapturedPhoto={props.saveCapturedPhoto}
          openBuiltinApp={props.openBuiltinApp}
          latestPhoto={props.state.photos[0]}
        />
      );
    case 'gallery':
      return (
        <GalleryApp
          state={props.state}
          deletePhoto={props.deletePhoto}
          registerBackHandler={props.registerBackHandler}
        />
      );
    case 'calculator':
      return <CalculatorApp />;
    case 'calendar':
      return <CalendarApp state={props.state} setState={props.setState} />;
    case 'clock':
      return <ClockApp state={props.state} setState={props.setState} />;
    case 'settings':
      return (
        <SettingsApp
          state={props.state}
          updateSettings={props.updateSettings}
          setWallpaper={props.setWallpaper}
          openGeneratedApp={props.openGeneratedApp}
          uninstallApp={props.uninstallApp}
          clearAppStorage={props.clearAppStorage}
          clearNotifications={props.clearNotifications}
          resetAllSimulatorData={props.resetAllSimulatorData}
          registerBackHandler={props.registerBackHandler}
        />
      );
    case 'files':
      return (
        <FilesApp
          state={props.state}
          deleteFile={props.deleteFile}
          registerBackHandler={props.registerBackHandler}
        />
      );
    case 'phone':
      return (
        <PhoneApp
          state={props.state}
          setState={props.setState}
          registerBackHandler={props.registerBackHandler}
          pendingDialTarget={props.pendingDialTarget}
          onConsumeDialTarget={props.onConsumeDialTarget}
        />
      );
    case 'messages':
      return (
        <MessagesApp
          state={props.state}
          setState={props.setState}
          registerBackHandler={props.registerBackHandler}
          pendingSmsTarget={props.pendingSmsTarget}
          onConsumeSmsTarget={props.onConsumeSmsTarget}
        />
      );
    case 'contacts':
      return (
        <ContactsApp
          state={props.state}
          setState={props.setState}
          openBuiltinApp={props.openBuiltinApp}
          registerBackHandler={props.registerBackHandler}
          onCallContact={props.onCallContact}
          onMessageContact={props.onMessageContact}
        />
      );
  }
};
