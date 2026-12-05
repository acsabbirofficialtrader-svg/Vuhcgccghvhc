import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  CloudUpload,
  Columns2,
  Copy,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FolderTree,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Layout,
  Loader2,
  Menu,
  Monitor,
  Package,
  Palette,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Server,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiFetch, downloadAuthedFile, getMemoryAuthToken } from '../lib/api';
import { bundleFilesForClientPreview } from '../lib/previewBundler';
import type {
  AndroidBuildConfig,
  BuilderChatMessage,
  BuilderFile,
  BuilderProject,
  BuilderProjectVersion,
  BuilderPromptSpec,
  UserSettings,
} from '../types';
import { BrandLogo } from './BrandLogo';
import { DeveloperPromptForm } from './DeveloperPromptForm';
import { MarkdownMessage } from './MarkdownMessage';
import { AndroidMobileSimulator } from './mobileSimulator/AndroidMobileSimulator';

interface DeveloperStudioViewProps {
  settings: UserSettings;
  onOpenMobileSidebar: () => void;
}

type StudioSideTab = 'ai' | 'share' | 'versions';
type MainWorkspaceTab = 'preview' | 'split' | 'code';
type MobilePane = 'preview' | 'code' | 'ai' | 'share';

interface GenFileActivity {
  path: string;
  systemLabel: string;
  status: 'building' | 'done';
}

const QUICK_AI_EDITS = [
  'এই বাটনের রং ও ডিজাইন আরও বাস্তবসম্মত করো',
  'লগইন ও প্রোফাইল অংশটি আরও উন্নত করো',
  'মোবাইল স্ক্রিন লেআউট আরও নিখুঁত করো',
  'ডার্ক/লাইট থিম সুইচ বাটন যোগ করো',
];

function inferClientSystemLabel(filePath: string, summary?: string, isBn = true): string {
  if (summary && summary.trim().length > 2) return summary.trim();
  const lower = filePath.toLowerCase();
  if (lower.endsWith('schema.sql')) return isBn ? 'SQLite ডাটাবেস টেবিল ও ডেটা মডেল' : 'SQLite Database Schema & Tables';
  if (lower.endsWith('db.js') || lower.endsWith('db.ts')) return isBn ? 'ডাটাবেস কানেকশন ও প্রোডাকশন সিড ডেটা' : 'Database Connection & Seed Data';
  if (lower.endsWith('server.js') || lower.endsWith('server.ts')) return isBn ? 'Node.js Express সার্ভার ও REST API' : 'Express REST API Server';
  if (lower.endsWith('app_icon.svg') || lower.endsWith('.svg')) return isBn ? 'কাস্টম ভেক্টর SVG লোগো ও অ্যাপ আইকন' : 'Custom Vector SVG Logo & App Icon';
  if (lower.endsWith('manifest.webmanifest')) return isBn ? 'মোবাইল PWA ইনস্টল ও হোম-স্ক্রিন ম্যানিফেস্ট' : 'Mobile PWA Install Manifest';
  if (lower === 'index.html') return isBn ? 'মূল ওয়েবপেজ কাঠামো, ন্যাভিগেশন ও মডাল' : 'Primary Web Layout & Navigation';
  if (lower === 'android_preview.html') return isBn ? 'অ্যান্ড্রয়েড মোবাইল অ্যাপ স্ক্রিন ও নেভিগেশন' : 'Android Mobile Screen & Navigation';
  if (lower.endsWith('.css')) return isBn ? 'প্রিমিয়াম ডিজাইন থিম ও রেসপন্সিভ স্টাইল' : 'Theme Styling & Responsive Design';
  if (lower === 'app.js' || lower.endsWith('.js')) return isBn ? 'ইন্টারঅ্যাক্টিভ লজিক, সার্চ, ফর্ম ও ডাটা সিঙ্ক' : 'Interactive Logic, Search & Persistence';
  if (lower.endsWith('androidmanifest.xml')) return isBn ? 'অ্যান্ড্রয়েড ম্যানিফেস্ট ও অ্যাপ পারমিশন' : 'Android Manifest & Permissions';
  if (lower.endsWith('build.gradle')) return isBn ? 'অ্যান্ড্রয়েড Gradle বিল্ড ও SDK কনফিগ' : 'Android Gradle Build Config';
  if (lower.endsWith('pubspec.yaml')) return isBn ? 'Flutter ডিপেন্ডেন্সি ও প্যাকেজ কনফিগ' : 'Flutter Dependencies Config';
  if (lower.endsWith('.dart')) return isBn ? 'Flutter নেটিভ স্ক্রিন ও মোবাইল উইজেট' : 'Flutter Native Mobile Screen';
  if (lower.endsWith('.tsx') || lower.endsWith('.ts')) return isBn ? 'React Native মোবাইল স্ক্রিন ও কম্পোনেন্ট' : 'React Native Screen Module';
  if (lower.endsWith('package.json')) return isBn ? 'প্রজেক্ট ডিপেন্ডেন্সি ও রানটাইম স্ক্রিপ্ট' : 'Package Dependencies & Scripts';
  if (lower.endsWith('.md')) return isBn ? 'প্রজেক্ট আর্কিটেকচার ও সেটআপ গাইড' : 'Architecture & Setup Guide';
  return isBn ? 'অ্যাপ্লিকেশন মডিউল ও সিস্টেম কনফিগারেশন' : 'Application Module & Config';
}

function getFileSystemMeta(file: BuilderFile, isBn: boolean) {
  const lower = file.path.toLowerCase();
  const label = inferClientSystemLabel(file.path, file.summary, isBn);
  const sizeKb = Math.max(0.2, file.content.length / 1024).toFixed(1);

  let category = isBn ? 'সিস্টেম মডিউল' : 'Module';
  let accent = '#10A37F';
  let Icon = FileCode2;

  if (lower.endsWith('.sql') || lower.endsWith('db.js') || lower.endsWith('db.ts')) {
    category = isBn ? 'ডাটাবেস সিস্টেম' : 'Database';
    accent = '#38BDF8';
    Icon = Database;
  } else if (lower.includes('server/') || lower.endsWith('server.js') || lower.endsWith('server.ts')) {
    category = isBn ? 'সার্ভার ও API' : 'Backend API';
    accent = '#818CF8';
    Icon = Server;
  } else if (lower.endsWith('.svg') || lower.includes('icon')) {
    category = isBn ? 'লোগো ও আইকন' : 'Logo & Icon';
    accent = '#F59E0B';
    Icon = ImageIcon;
  } else if (lower === 'android_preview.html' || lower.endsWith('.dart') || lower.includes('android/') || lower.endsWith('.tsx')) {
    category = isBn ? 'অ্যান্ড্রয়েড অ্যাপ' : 'Android App';
    accent = '#34D399';
    Icon = Smartphone;
  } else if (lower.endsWith('.html')) {
    category = isBn ? 'UI লেআউট' : 'UI Structure';
    accent = '#10A37F';
    Icon = Layout;
  } else if (lower.endsWith('.css')) {
    category = isBn ? 'থিম ও স্টাইল' : 'Design Theme';
    accent = '#EC4899';
    Icon = Palette;
  } else if (lower.endsWith('.js')) {
    category = isBn ? 'অ্যাপ লজিক' : 'App Logic';
    accent = '#22D3EE';
    Icon = Cpu;
  } else if (lower.endsWith('.webmanifest') || lower.endsWith('package.json') || lower.endsWith('.yaml') || lower.endsWith('.gradle') || lower.endsWith('.xml')) {
    category = isBn ? 'কনফিগারেশন' : 'Configuration';
    accent = '#A78BFA';
    Icon = Package;
  }

  return { label, sizeKb, category, accent, Icon };
}

function summarizeFileCapabilities(file: BuilderFile, isBn: boolean): string[] {
  const lower = file.path.toLowerCase();
  const text = file.content || '';
  const items: string[] = [];

  if (lower.endsWith('.sql')) {
    const tables = Array.from(text.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"']?([a-zA-Z0-9_]+)/gi)).map((m) => m[1]);
    if (tables.length > 0) {
      items.push(
        isBn
          ? `তৈরিকৃত ডাটাবেস টেবিল (${tables.length}টি): ${tables.slice(0, 8).join(', ')}`
          : `Database Tables (${tables.length}): ${tables.slice(0, 8).join(', ')}`
      );
    }
    items.push(isBn ? 'সম্পূর্ণ রিলেশনাল ও রিয়াল-টাইম ডেটা স্কিমা সেটআপ সম্পন্ন' : 'Relational schema & constraints configured');
  } else if (lower.includes('server') && (lower.endsWith('.js') || lower.endsWith('.ts'))) {
    const routes = Array.from(text.matchAll(/\bapp\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)/gi)).map(
      (m) => `${m[1].toUpperCase()} ${m[2]}`
    );
    if (routes.length > 0) {
      items.push(
        isBn
          ? `সক্রিয় REST API এন্ডপয়েন্ট (${routes.length}টি): ${routes.slice(0, 6).join(' · ')}`
          : `Active REST Endpoints (${routes.length}): ${routes.slice(0, 6).join(' · ')}`
      );
    }
    if (/scrypt|hash|auth|token|session/i.test(text)) {
      items.push(isBn ? 'সিকিউর পাসওয়ার্ড হ্যাশিং ও ইউজার অথেনটিকেশন মিডলওয়্যার যুক্ত' : 'Secure authentication & validation middleware included');
    }
    items.push(isBn ? 'স্ট্যাটিক ফাইল সার্ভিং ও SQLite ডাটাবেস কানেকশন সক্রিয়' : 'Static serving & SQLite persistence connected');
  } else if (lower.endsWith('.html')) {
    const hasSvg = /<svg\b/i.test(text);
    const hasNav = /<nav\b|<header\b/i.test(text);
    const hasForms = /<form\b|<input\b/i.test(text);
    const hasTabs = /data-tab=|bottom-nav|tab-bar/i.test(text);
    if (hasSvg) items.push(isBn ? 'কাস্টম ব্র্যান্ড SVG লোগো ও ভেক্টর আইকন সিস্টেম সংযুক্ত' : 'Custom SVG brand logo & vector icon system embedded');
    if (hasNav) items.push(isBn ? 'রেসপন্সিভ ন্যাভিগেশন বার ও মাল্টি-সেকশন কাঠামো' : 'Responsive navigation header & multi-section layout');
    if (hasForms) items.push(isBn ? 'ইন্টারঅ্যাক্টিভ ফর্ম, সার্চ ইনপুট ও ফিল্টার কন্ট্রোল' : 'Interactive forms, search & filter controls');
    if (hasTabs) items.push(isBn ? 'ট্যাব সুইচিং ও মোবাইল Back/Home নেভিগেশন সাপোর্ট' : 'Tab switching & hardware Back/Home navigation support');
    if (items.length === 0) items.push(isBn ? 'সম্পূর্ণ ব্রাউজার-রেডি মার্কআপ ও রিসোর্স লিংকিং' : 'Browser-ready layout structure & linked assets');
  } else if (lower.endsWith('.css')) {
    const hasDark = /#0[0-9a-f]{5}|rgba\(|--bg/i.test(text);
    const hasMedia = /@media/i.test(text);
    items.push(
      hasDark
        ? isBn
          ? 'কাস্টম কালার ভ্যারিয়েবল, কার্ড এলিভেশন ও গ্লোবাল থিম স্টাইলিং'
          : 'Custom color variables, card elevation & global theming'
        : isBn
          ? 'গ্লোবাল টাইপোগ্রাফি, বাটন স্টেট ও আধুনিক UI লেআউট স্টাইলিং'
          : 'Global typography, button states & modern layout CSS'
    );
    items.push(
      hasMedia
        ? isBn
          ? 'মোবাইল ও ডেস্কটপ রেসপন্সিভ ব্রেকপয়েন্ট ও স্মুথ ট্রানজিশন'
          : 'Mobile & desktop responsive breakpoints with smooth transitions'
        : isBn
          ? 'সম্পূর্ণ গ্রিড ও ফ্লেক্সবক্স লেআউট কন্ট্রোল'
          : 'Complete grid & flexbox layout controls'
    );
  } else if (lower.endsWith('.js')) {
    const fnCount = (text.match(/\bfunction\s+[a-zA-Z0-9_]+|const\s+[a-zA-Z0-9_]+\s*=\s*(?:async\s*)?\(/g) || []).length;
    const usesStorage = /localStorage/i.test(text);
    const usesFetch = /\bfetch\s*\(/i.test(text);
    const hasSvg = /<svg\b/i.test(text);
    items.push(
      isBn
        ? `সক্রিয় ইন্টারঅ্যাক্টিভ ফাংশন ও হ্যান্ডলার (${Math.max(1, fnCount)}টি মডিউল)`
        : `Active interactive handlers & modules (${Math.max(1, fnCount)} functions)`
    );
    if (usesStorage) items.push(isBn ? 'অটোমেটিক ডাটা সেভ ও localStorage / ক্লাউড সিঙ্ক চালু' : 'Automatic localStorage & SQLite runtime persistence');
    if (usesFetch) items.push(isBn ? 'ব্যাকএন্ড REST API এর সাথে লাইভ ডেটা আদান-প্রদান যুক্ত' : 'Live backend REST API data sync enabled');
    if (hasSvg) items.push(isBn ? 'ডায়নামিক কার্ড ও বাটনে রিয়েল ভেক্টর SVG আইকন রেন্ডারিং' : 'Dynamic inline SVG icon rendering for cards & actions');
  } else if (lower.endsWith('.svg')) {
    items.push(isBn ? '৫১২x৫১২ হাই-রেজোলিউশন স্কেলেবল ভেক্টর গ্রাফিক্স ব্র্যান্ড আইকন' : '512x512 scalable vector brand emblem');
    items.push(isBn ? 'মোবাইল অ্যাপ লঞ্চার, ওয়েবসাইট ফ্যাভিকন ও PWA ইনস্টলে সংযুক্ত' : 'Wired to mobile app launcher, favicon & PWA install manifest');
  } else if (lower.endsWith('.webmanifest')) {
    items.push(isBn ? 'অফলাইন অ্যাপ লঞ্চ কনফিগ ও হোম-স্ক্রিন শর্টকাট প্রোফাইল' : 'Standalone PWA launch config & home-screen shortcut manifest');
  } else if (lower.endsWith('.dart') || lower.endsWith('.tsx') || lower.includes('android/')) {
    items.push(isBn ? 'নেটিভ অ্যান্ড্রয়েড মোবাইল স্ক্রিন, প্যাকেজ ও পারমিশন সিস্টেম' : 'Native Android screen navigation, package & permissions config');
  } else {
    items.push(isBn ? 'সম্পূর্ণ কনফিগারেশন ও রানটাইম ডিপেন্ডেন্সি যুক্ত' : 'Complete project configuration & runtime setup');
  }

  return items;
}

export const DeveloperStudioView: React.FC<DeveloperStudioViewProps> = ({
  settings,
  onOpenMobileSidebar,
}) => {
  const isBn = settings.general.language !== 'en';

  const [projects, setProjects] = useState<Array<BuilderProject & { fileCount?: number }>>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [activeProject, setActiveProject] = useState<BuilderProject | null>(null);
  const [versions, setVersions] = useState<BuilderProjectVersion[]>([]);
  const [chatMessages, setChatMessages] = useState<BuilderChatMessage[]>([]);

  // Generation progress state (Zero raw code exposure — File Names + Added Systems only)
  const [generating, setGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState({ stage: '', percent: 0, message: '' });
  const [genSteps, setGenSteps] = useState<Array<{ id: string; label: string; status: 'active' | 'done' }>>([]);
  const [genFiles, setGenFiles] = useState<GenFileActivity[]>([]);
  const [buildReadyModalOpen, setBuildReadyModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  // Workspace view states
  const [mainTab, setMainTab] = useState<MainWorkspaceTab>('preview');
  const [sideTab, setSideTab] = useState<StudioSideTab>('ai');
  const [mobilePane, setMobilePane] = useState<MobilePane>('preview');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [previewTargetEntry, setPreviewTargetEntry] = useState<string>('index.html');
  const [previewRefreshKey, setPreviewRefreshKey] = useState(0);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);

  // Architecture / File System Inspector state (No raw code editor)
  const [activeFilePath, setActiveFilePath] = useState<string>('index.html');
  const [creatingModule, setCreatingModule] = useState(false);
  const [newModuleName, setNewModuleName] = useState('');

  // AI Edit state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiEditing, setAiEditing] = useState(false);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  // Publish & Android config state
  const [publishing, setPublishing] = useState(false);
  const [androidDraft, setAndroidDraft] = useState<AndroidBuildConfig | null>(null);
  const [savingAndroid, setSavingAndroid] = useState(false);

  // Debounced SQLite runtime data persistence
  const runtimeSyncTimerRef = useRef<number | null>(null);
  const activeProjectIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeProjectIdRef.current = activeProject?.id || null;
  }, [activeProject?.id]);

  const showNotice = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 3000);
  }, []);

  const loadProjects = useCallback(async () => {
    setLoadingProjects(true);
    try {
      const res = await apiFetch<{ projects: Array<BuilderProject & { fileCount?: number }> }>(
        '/api/builder/projects'
      );
      setProjects(res.projects);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load projects.');
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'mafia-preview-error') {
        const msg = String(e.data.message || 'Runtime preview error');
        setPreviewError(msg);
      } else if (e.data.type === 'mafia-app-storage-sync') {
        const projectId = activeProjectIdRef.current;
        if (!previewIframeRef.current || e.source !== previewIframeRef.current.contentWindow) return;
        const payload = e.data.data;
        if (!projectId || !payload || typeof payload !== 'object' || Array.isArray(payload)) return;
        const cleanData: Record<string, string> = {};
        for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
          if (typeof k === 'string' && typeof v === 'string') {
            cleanData[k] = v;
          }
        }
        setActiveProject((prev) => (prev && prev.id === projectId ? { ...prev, runtimeData: cleanData } : prev));
        if (runtimeSyncTimerRef.current) window.clearTimeout(runtimeSyncTimerRef.current);
        runtimeSyncTimerRef.current = window.setTimeout(() => {
          void apiFetch(`/api/builder/projects/${projectId}/runtime-data`, {
            method: 'PUT',
            body: JSON.stringify({ data: cleanData }),
          }).catch(() => {});
        }, 450);
      }
    };
    window.addEventListener('message', onMsg);
    return () => {
      window.removeEventListener('message', onMsg);
      if (runtimeSyncTimerRef.current) window.clearTimeout(runtimeSyncTimerRef.current);
    };
  }, []);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length]);

  const applyProjectData = useCallback(
    (proj: BuilderProject, vers: BuilderProjectVersion[], msgs: BuilderChatMessage[]) => {
      setActiveProject(proj);
      setVersions(vers);
      setChatMessages(msgs);
      setAndroidDraft(proj.androidConfig);
      setPreviewError(null);
      setPreviewDevice(proj.targetType === 'android' ? 'mobile' : 'desktop');
      setPreviewTargetEntry(proj.entryHtml || 'index.html');
      const firstFile =
        proj.files.find((f) => f.path === proj.entryHtml)?.path ||
        proj.files[0]?.path ||
        'index.html';
      setActiveFilePath(firstFile);
      setMainTab('preview');
      setMobilePane('preview');
    },
    []
  );

  const handleOpenProject = async (id: string) => {
    setErrorMsg('');
    setBuildReadyModalOpen(false);
    try {
      const res = await apiFetch<{
        project: BuilderProject;
        versions: BuilderProjectVersion[];
        messages: BuilderChatMessage[];
      }>(`/api/builder/projects/${id}`);
      applyProjectData(res.project, res.versions, res.messages);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to open project.');
    }
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await apiFetch(`/api/builder/projects/${id}`, { method: 'DELETE' });
      setProjects((prev) => prev.filter((p) => p.id !== id));
      if (activeProject?.id === id) setActiveProject(null);
      showNotice(isBn ? 'প্রজেক্ট মুছে ফেলা হয়েছে।' : 'Project deleted.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete project.');
    }
  };

  const handleStartGenerate = async (spec: BuilderPromptSpec) => {
    setGenerating(true);
    setBuildReadyModalOpen(false);
    setErrorMsg('');
    setGenProgress({
      stage: 'analyzing',
      percent: 8,
      message: isBn ? 'আপনার ধারণা অনুযায়ী প্রতিটি ফাইল ও সিস্টেম সেটআপ শুরু হচ্ছে...' : 'Setting up files & systems...',
    });
    setGenSteps([
      {
        id: 'step-analyze',
        label: isBn ? 'মূল ধারণা বিশ্লেষণ ও সম্পূর্ণ সিস্টেম পরিকল্পনা' : 'Analyzing idea & planning all systems',
        status: 'active',
      },
    ]);
    setGenFiles([
      {
        path: 'database/schema.sql',
        systemLabel: isBn ? 'SQLite ডাটাবেস টেবিল ও ডেটা মডেল' : 'SQLite Database Schema',
        status: 'building',
      },
      {
        path: 'assets/icon/app_icon.svg',
        systemLabel: isBn ? 'কাস্টম ব্র্যান্ড লোগো ও রিয়েল আইকন' : 'Custom SVG Brand Logo & Icon',
        status: 'building',
      },
    ]);

    try {
      const headers = new Headers({
        'Content-Type': 'application/json',
        'X-Requested-With': 'SWEETEX',
      });
      const token = getMemoryAuthToken();
      if (token) headers.set('Authorization', `Bearer ${token}`);

      const res = await fetch('/api/builder/projects/generate', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify(spec),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({ error: `Error ${res.status}` }));
        throw new Error(errBody.error || `Generation failed (${res.status})`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Stream unavailable.');

      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = 'message';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (!line || line.startsWith(':')) continue;
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const payloadStr = line.slice(5).trim();
            try {
              const payload = JSON.parse(payloadStr) as Record<string, unknown>;
              if (currentEvent === 'progress') {
                setGenProgress({
                  stage: String(payload.stage || ''),
                  percent: Number(payload.percent || 0),
                  message: String(payload.message || ''),
                });
                const applyStep = (rawStep: unknown) => {
                  if (!rawStep || typeof rawStep !== 'object') return;
                  const st = rawStep as { id?: string; label?: string; status?: 'active' | 'done' };
                  if (!st.id || !st.label) return;
                  setGenSteps((prev) => {
                    const exists = prev.some((x) => x.id === st.id);
                    const nextStatus = st.status === 'done' ? 'done' : 'active';
                    if (exists) {
                      return prev.map((x) => (x.id === st.id ? { ...x, label: st.label!, status: nextStatus } : x));
                    }
                    return [...prev, { id: st.id!, label: st.label!, status: nextStatus }];
                  });
                };
                applyStep(payload.stepItem);
                applyStep(payload.nextStep);

                if (Array.isArray(payload.fileActivities)) {
                  const incoming = payload.fileActivities as GenFileActivity[];
                  setGenFiles((prev) => {
                    const map = new Map<string, GenFileActivity>();
                    for (const item of prev) map.set(item.path, item);
                    for (const inc of incoming) {
                      if (inc && inc.path) {
                        map.set(inc.path, {
                          path: inc.path,
                          systemLabel: inc.systemLabel || inferClientSystemLabel(inc.path, undefined, isBn),
                          status: inc.status === 'done' ? 'done' : 'building',
                        });
                      }
                    }
                    return Array.from(map.values());
                  });
                }
              } else if (currentEvent === 'complete') {
                const proj = payload.project as BuilderProject;
                const vers = (payload.versions || []) as BuilderProjectVersion[];
                const msgs = (payload.messages || []) as BuilderChatMessage[];
                setGenProgress({
                  stage: 'packaging',
                  percent: 100,
                  message: isBn
                    ? '১০০% সম্পূর্ণ! সব ফাইল ও সিস্টেম রানের জন্য প্রস্তুত।'
                    : '100% Complete! Every file & system is ready to run.',
                });
                setGenSteps((prev) => prev.map((s) => ({ ...s, status: 'done' })));
                setGenFiles(
                  proj.files.map((f) => ({
                    path: f.path,
                    systemLabel: inferClientSystemLabel(f.path, f.summary, isBn),
                    status: 'done',
                  }))
                );
                applyProjectData(proj, vers, msgs);
                setBuildReadyModalOpen(true);
                void loadProjects();
                showNotice(isBn ? 'সম্পূর্ণ প্রজেক্ট ১০০% প্রস্তুত — রান করে দেখুন!' : 'Build 100% complete — ready to run!');
              } else if (currentEvent === 'error') {
                throw new Error(String(payload.error || 'AI generation failed.'));
              }
            } catch (parseErr) {
              if (currentEvent === 'error') throw parseErr;
            }
          }
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleAiEditSubmit = async (
    customPrompt?: string,
    mode: 'design-update' | 'code-ask' | 'fix-error' = 'design-update'
  ) => {
    if (!activeProject) return;
    const promptText = (customPrompt ?? aiPrompt).trim();
    if (!promptText || aiEditing) return;

    setAiEditing(true);
    setErrorMsg('');
    if (!customPrompt) setAiPrompt('');

    try {
      const res = await apiFetch<{
        project: BuilderProject;
        changedFiles: string[];
        versions: BuilderProjectVersion[];
        messages: BuilderChatMessage[];
      }>(`/api/builder/projects/${activeProject.id}/ai-edit`, {
        method: 'POST',
        body: JSON.stringify({
          instruction: promptText,
          activeFilePath,
          mode,
        }),
      });

      setActiveProject(res.project);
      setVersions(res.versions);
      setChatMessages(res.messages);
      setPreviewError(null);
      setPreviewRefreshKey((k) => k + 1);

      if (res.changedFiles.length > 0) {
        if (!res.changedFiles.includes(activeFilePath)) {
          setActiveFilePath(res.changedFiles[0]);
        }
        showNotice(
          isBn
            ? `${res.changedFiles.length}টি ফাইলের সিস্টেম আপডেট ও লাইভ রিফ্রেশ সম্পন্ন হয়েছে।`
            : `Updated ${res.changedFiles.length} module(s) & refreshed live runner.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI edit failed.');
    } finally {
      setAiEditing(false);
    }
  };

  const activeFile: BuilderFile | undefined = useMemo(() => {
    if (!activeProject) return undefined;
    return activeProject.files.find((f) => f.path === activeFilePath) || activeProject.files[0];
  }, [activeProject, activeFilePath]);

  const activeFileMeta = useMemo(() => {
    if (!activeFile) return null;
    return getFileSystemMeta(activeFile, isBn);
  }, [activeFile, isBn]);

  const activeFileCapabilities = useMemo(() => {
    if (!activeFile) return [];
    return summarizeFileCapabilities(activeFile, isBn);
  }, [activeFile, isBn]);

  const svgIconPreviewUri = useMemo(() => {
    if (!activeFile || !activeFile.path.toLowerCase().endsWith('.svg')) return null;
    const trimmed = activeFile.content.trim();
    if (!trimmed.startsWith('<svg')) return null;
    return `data:image/svg+xml;utf8,${encodeURIComponent(trimmed)}`;
  }, [activeFile]);

  const handleRequestNewModule = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newModuleName.trim();
    if (!clean || !activeProject) return;
    setCreatingModule(false);
    setNewModuleName('');
    setSideTab('ai');
    setMobilePane('ai');
    void handleAiEditSubmit(
      isBn
        ? `এই প্রজেক্টে "${clean}" নামে নতুন একটি সম্পূর্ণ ফিচার/ফাইল ও প্রয়োজনীয় সিস্টেম যুক্ত করো এবং ন্যাভিগেশনের সাথে সংযুক্ত করো।`
        : `Add a complete module/file named "${clean}" with full interactive functionality and wire it into navigation.`,
      'design-update'
    );
  };

  const handleDeleteFile = async (pathToDelete: string) => {
    if (!activeProject || activeProject.files.length <= 1) return;
    const remaining = activeProject.files.filter((f) => f.path !== pathToDelete);
    setActiveProject((prev) => (prev ? { ...prev, files: remaining } : prev));
    if (activeFilePath === pathToDelete && remaining[0]) {
      setActiveFilePath(remaining[0].path);
    }
    try {
      const res = await apiFetch<{
        project: BuilderProject;
        versions: BuilderProjectVersion[];
      }>(`/api/builder/projects/${activeProject.id}/files`, {
        method: 'PUT',
        body: JSON.stringify({
          files: remaining,
          createSnapshot: true,
          label: `Removed ${pathToDelete}`,
        }),
      });
      setActiveProject(res.project);
      setVersions(res.versions);
      setPreviewRefreshKey((k) => k + 1);
      showNotice(isBn ? `${pathToDelete} ফাইলটি সরানো হয়েছে।` : `Removed ${pathToDelete}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove file.');
    }
  };

  const handleRestoreVersion = async (versionId: string, versionNumber: number) => {
    if (!activeProject) return;
    try {
      const res = await apiFetch<{
        project: BuilderProject;
        versions: BuilderProjectVersion[];
      }>(`/api/builder/projects/${activeProject.id}/restore/${versionId}`, {
        method: 'POST',
      });
      setActiveProject(res.project);
      setVersions(res.versions);
      setPreviewError(null);
      setPreviewRefreshKey((k) => k + 1);
      showNotice(
        isBn ? `ভার্সন v${versionNumber} রিস্টোর করা হয়েছে।` : `Restored version v${versionNumber}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to restore version.');
    }
  };

  const handleDownload = async (scope: 'full' | 'android' | 'standalone' | 'android-html') => {
    if (!activeProject) return;
    try {
      const slug = activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mafia-app';
      const ext = scope === 'standalone' || scope === 'android-html' ? 'html' : 'zip';
      await downloadAuthedFile(
        `/api/builder/projects/${activeProject.id}/download?scope=${scope}`,
        `${slug}-${scope}.${ext}`
      );
      showNotice(isBn ? 'ডাউনলোড শুরু হয়েছে!' : 'Download started!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handlePublish = async () => {
    if (!activeProject) return;
    setPublishing(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{
        project: BuilderProject;
        publicUrl: string;
      }>(`/api/builder/projects/${activeProject.id}/publish`, {
        method: 'POST',
        body: JSON.stringify({ provider: 'mafia-cloud' }),
      });
      setActiveProject(res.project);
      void loadProjects();
      showNotice(isBn ? 'লাইভ লিংক তৈরি ও পাবলিশ হয়েছে!' : 'Published live!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Publish failed.');
    } finally {
      setPublishing(false);
    }
  };

  const handleSaveAndroidSettings = async () => {
    if (!activeProject || !androidDraft) return;
    setSavingAndroid(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{
        project: BuilderProject;
      }>(`/api/builder/projects/${activeProject.id}/android-build`, {
        method: 'POST',
        body: JSON.stringify(androidDraft),
      });
      setActiveProject(res.project);
      setAndroidDraft(res.project.androidConfig);
      showNotice(isBn ? 'অ্যান্ড্রয়েড অ্যাপ কনফিগ সংরক্ষিত হয়েছে।' : 'Android app settings saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save Android settings.');
    } finally {
      setSavingAndroid(false);
    }
  };

  const handleResetRuntimeData = async () => {
    if (!activeProject) return;
    try {
      await apiFetch(`/api/builder/projects/${activeProject.id}/runtime-data`, {
        method: 'PUT',
        body: JSON.stringify({ data: {} }),
      });
      setActiveProject((prev) => (prev ? { ...prev, runtimeData: {} } : prev));
      setPreviewRefreshKey((k) => k + 1);
      showNotice(isBn ? 'অ্যাপের সেভ করা ডাটা রিসেট হয়েছে।' : 'App runtime data reset.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reset data.');
    }
  };

  const hasAndroidPreviewFile = useMemo(() => {
    if (!activeProject) return false;
    return activeProject.files.some((f) => f.path === 'android_preview.html');
  }, [activeProject]);

  const bundledPreviewHtml = useMemo(() => {
    if (!activeProject) return '';
    const entry =
      previewTargetEntry === 'android_preview.html' && hasAndroidPreviewFile
        ? 'android_preview.html'
        : activeProject.entryHtml;
    return bundleFilesForClientPreview(activeProject.files, entry, {
      initialRuntimeData: activeProject.runtimeData || {},
    });
  }, [activeProject, previewTargetEntry, hasAndroidPreviewFile]);

  const handleSimulatorRuntimeSync = useCallback((projectId: string, cleanData: Record<string, string>) => {
    setActiveProject((prev) => (prev && prev.id === projectId ? { ...prev, runtimeData: cleanData } : prev));
    if (runtimeSyncTimerRef.current) window.clearTimeout(runtimeSyncTimerRef.current);
    runtimeSyncTimerRef.current = window.setTimeout(() => {
      void apiFetch(`/api/builder/projects/${projectId}/runtime-data`, {
        method: 'PUT',
        body: JSON.stringify({ data: cleanData }),
      }).catch(() => {});
    }, 450);
  }, []);

  // Zero-Raw-Code Step-by-Step File & System Build Overlay + 100% Completion Runner Dialog
  const generationBanner = (generating || buildReadyModalOpen) && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-[#1C212C] bg-[#0B0D12] p-5 shadow-2xl sm:p-6">
        <div className="flex items-center gap-3">
          <BrandLogo size={38} />
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-base font-bold text-slate-100">
              {generating
                ? isBn
                  ? 'Mafia AI প্রতিটি ফাইল ও সিস্টেম তৈরি করছে...'
                  : 'Mafia AI is setting up files & systems...'
                : isBn
                  ? `${activeProject?.name || 'প্রজেক্ট'} ১০০% তৈরি সম্পন্ন!`
                  : `${activeProject?.name || 'Project'} 100% Built & Ready!`}
            </h3>
            <p className="truncate text-xs text-slate-400">{genProgress.message}</p>
          </div>
          <span className="rounded-lg border border-[#10A37F]/40 bg-[#10A37F]/15 px-2.5 py-1 font-mono text-xs font-bold text-[#34D399] tabular-nums">
            {generating ? `${genProgress.percent}%` : '100%'}
          </span>
        </div>

        <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[#161B26]">
          <div
            className="h-full rounded-full bg-[#10A37F] transition-all duration-500"
            style={{ width: `${generating ? Math.max(8, genProgress.percent) : 100}%` }}
          />
        </div>

        {/* High-Level Step Progress */}
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {genSteps.map((step) => (
            <div
              key={step.id}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-all ${
                step.status === 'done'
                  ? 'border-[#10A37F]/40 bg-[#10A37F]/10 text-slate-100'
                  : 'border-[#252D3D] bg-[#11151E] text-[#34D399]'
              }`}
            >
              {step.status === 'done' ? (
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#10A37F] text-white">
                  <Check className="h-3 w-3" />
                </span>
              ) : (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#10A37F]" />
              )}
              <span className="min-w-0 flex-1 truncate font-medium">{step.label}</span>
            </div>
          ))}
        </div>

        {/* File-by-File System Feed (ZERO RAW CODE SHOWN) */}
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-400">
            <span className="flex items-center gap-1.5">
              <FolderTree className="h-3.5 w-3.5 text-[#10A37F]" />
              {isBn ? 'ফাইল ও যুক্ত হওয়া সিস্টেম তালিকা:' : 'Files & Installed Systems:'}
            </span>
            <span className="font-mono text-slate-500 tabular-nums">
              {genFiles.length} {isBn ? 'টি ফাইল' : 'files'}
            </span>
          </div>
          <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-[#1C212C] bg-[#06080C] p-2.5">
            {genFiles.map((item) => {
              const meta = getFileSystemMeta(
                { path: item.path, language: 'text', content: '', summary: item.systemLabel },
                isBn
              );
              const ItemIcon = meta.Icon;
              return (
                <div
                  key={item.path}
                  className="flex items-center gap-2.5 rounded-lg border border-[#171C26] bg-[#0C0F16] px-3 py-2"
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10"
                    style={{ backgroundColor: `${meta.accent}18` }}
                  >
                    <ItemIcon className="h-3.5 w-3.5" style={{ color: meta.accent }} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono truncate text-xs font-semibold text-slate-100">{item.path}</span>
                      <span className="hidden rounded bg-[#161B26] px-1.5 py-0.5 text-[10px] font-medium text-slate-300 sm:inline">
                        {meta.category}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-slate-400">{item.systemLabel}</p>
                  </div>
                  {item.status === 'done' ? (
                    <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#34D399]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">{isBn ? 'সম্পন্ন' : 'Ready'}</span>
                    </span>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-amber-300">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span className="hidden sm:inline">{isBn ? 'যুক্ত হচ্ছে' : 'Building'}</span>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 100% Completed Primary Launch Actions */}
        {!generating && buildReadyModalOpen && activeProject && (
          <div className="mt-5 flex flex-col items-stretch justify-end gap-2.5 border-t border-[#1C212C] pt-4 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => {
                setBuildReadyModalOpen(false);
                setMainTab('code');
                setMobilePane('code');
              }}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#242C3D] bg-[#161B26] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-[#10A37F]"
            >
              <FolderTree className="h-4 w-4 text-[#10A37F]" />
              <span>{isBn ? 'সব ফাইল ও সিস্টেম দেখুন' : 'Inspect Files & Systems'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBuildReadyModalOpen(false);
                setMainTab('preview');
                setMobilePane('preview');
                setPreviewRefreshKey((k) => k + 1);
              }}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#10A37F] px-5 py-2 text-sm font-bold text-white shadow-lg transition hover:bg-[#0D8A6B]"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{isBn ? 'এখনই রান করে দেখুন' : 'Run & Launch Now'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const renderLiveRunner = () => {
    if (!activeProject) return null;

    const iframeNode = (
      <iframe
        ref={previewIframeRef}
        key={`${activeProject.id}-${activeProject.currentVersion}-${previewTargetEntry}-${previewRefreshKey}`}
        title={`${activeProject.name} Live Runner`}
        sandbox="allow-scripts allow-forms allow-modals"
        srcDoc={bundledPreviewHtml}
        className="h-full w-full bg-[#050608]"
      />
    );

    if (previewDevice === 'desktop') {
      return (
        <div className="h-full w-full overflow-hidden rounded-xl border border-[#1C212C] bg-[#0B0D12] shadow-2xl">
          {iframeNode}
        </div>
      );
    }

    return (
      <AndroidMobileSimulator
        activeProject={activeProject}
        activeProjectPreviewHtml={bundledPreviewHtml}
        previewTargetEntry={previewTargetEntry}
        previewRefreshKey={previewRefreshKey}
        isBn={isBn}
        onSyncActiveProjectRuntimeData={handleSimulatorRuntimeSync}
        onPreviewError={setPreviewError}
      />
    );
  };

  // No-Raw-Code File & System Architecture Detail Card
  const renderSystemDetailPane = () => {
    if (!activeFile || !activeFileMeta) return null;
    const ActiveIcon = activeFileMeta.Icon;

    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#050608] p-4 sm:p-6">
        <div className="mx-auto w-full max-w-3xl space-y-5">
          {/* Header Card */}
          <div className="rounded-2xl border border-[#1C212C] bg-[#0B0D12] p-5 shadow-lg">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/10"
                  style={{ backgroundColor: `${activeFileMeta.accent}1A` }}
                >
                  <ActiveIcon className="h-6 w-6" style={{ color: activeFileMeta.accent }} />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-mono truncate text-base font-bold text-slate-100">
                      {activeFile.path}
                    </h2>
                    <span className="rounded-md border border-[#10A37F]/40 bg-[#10A37F]/15 px-2 py-0.5 text-[11px] font-semibold text-[#34D399]">
                      {activeFileMeta.category}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-300">{activeFileMeta.label}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1 rounded-lg border border-[#10A37F]/40 bg-[#10A37F]/10 px-2.5 py-1 text-xs font-semibold text-[#34D399]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{isBn ? '১০০% সক্রিয়' : 'Verified Ready'}</span>
                </span>
                <span className="rounded-lg border border-[#1C212C] bg-[#050608] px-2.5 py-1 font-mono text-xs text-slate-400 tabular-nums">
                  {activeFileMeta.sizeKb} KB
                </span>
              </div>
            </div>
          </div>

          {/* Live Vector Emblem Preview when inspecting SVG logo/icon */}
          {svgIconPreviewUri && (
            <div className="flex items-center gap-4 rounded-2xl border border-[#1C212C] bg-[#0B0D12] p-4">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#1C212C] bg-[#050608] p-2">
                <img src={svgIconPreviewUri} alt={activeFile.path} className="h-full w-full object-contain" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-slate-100">
                  {isBn ? 'রিয়েল ভেক্টর অ্যাপ লোগো ও আইকন প্রিভিউ' : 'Real Vector Logo & App Icon Preview'}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  {isBn
                    ? 'এই কাস্টম ভেক্টর লোগোটি আপনার ওয়েবসাইট, অ্যান্ড্রয়েড মোবাইল অ্যাপ আইকন ও PWA ইনস্টল প্রোফাইলে স্বয়ংক্রিয়ভাবে যুক্ত রয়েছে।'
                    : 'This bespoke vector emblem is wired automatically to your website, Android launcher icon, and PWA manifest.'}
                </p>
              </div>
            </div>
          )}

          {/* Added Systems Breakdown (No Raw Code) */}
          <div className="rounded-2xl border border-[#1C212C] bg-[#0B0D12] p-5">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold text-slate-200">
              <ShieldCheck className="h-4 w-4 text-[#10A37F]" />
              <span>
                {isBn
                  ? 'এই ফাইলের ভেতরে যুক্ত করা সিস্টেম ও ফিচারসমূহ'
                  : 'Systems & Capabilities Built Inside This File'}
              </span>
            </div>

            <div className="space-y-2.5">
              {activeFileCapabilities.map((cap, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2.5 rounded-xl border border-[#1A202C] bg-[#07090E] p-3 text-xs leading-relaxed text-slate-200"
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#10A37F]/20 text-[#34D399]">
                    <Check className="h-3 w-3" />
                  </span>
                  <span>{cap}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1C212C] bg-[#0B0D12] p-4">
            <button
              type="button"
              onClick={() => {
                setSideTab('ai');
                setMobilePane('ai');
                setAiPrompt(
                  isBn
                    ? `${activeFile.path} ফাইলের সিস্টেমটি আরও উন্নত করে নতুন ফিচার যুক্ত করো:`
                    : `Upgrade features inside ${activeFile.path}: `
                );
              }}
              className="flex min-h-[40px] items-center gap-2 rounded-xl border border-[#252D3D] bg-[#161B26] px-4 py-2 text-xs font-semibold text-slate-100 transition hover:border-[#10A37F]"
            >
              <Sparkles className="h-4 w-4 text-[#10A37F]" />
              <span>{isBn ? 'AI দিয়ে এই ফাইল আপডেট করুন' : 'Update This Module with AI'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMainTab('preview');
                setMobilePane('preview');
                setPreviewRefreshKey((k) => k + 1);
              }}
              className="flex min-h-[40px] items-center gap-2 rounded-xl bg-[#10A37F] px-5 py-2 text-xs font-bold text-white transition hover:bg-[#0D8A6B]"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>{isBn ? 'লাইভ রান করে দেখুন' : 'Run Live Preview'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Dashboard / Form Mode — 100% Pitch-Black Dark IDE Background
  if (!activeProject) {
    return (
      <div className="flex h-full flex-col overflow-y-auto bg-[#050608] text-slate-100">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between border-b border-[#1C212C] bg-[#090B10] px-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-300 hover:bg-[#161B26] md:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2.5">
              <BrandLogo size={28} />
              <span className="font-display text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap">
                {isBn ? 'ওয়েবসাইট ও অ্যাপ ডেভেলপার' : 'AI Website & App Developer'}
              </span>
            </div>
          </div>

          <span className="hidden text-xs font-medium text-slate-400 sm:inline">
            Mafia AI · Dark Studio
          </span>
        </header>

        {errorMsg && (
          <div className="mx-auto mt-4 w-full max-w-5xl px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between rounded-xl border border-red-900/60 bg-red-950/60 px-4 py-3 text-xs font-medium text-red-200">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg('')} className="underline">
                Close
              </button>
            </div>
          </div>
        )}

        <DeveloperPromptForm
          isBn={isBn}
          projects={projects}
          loadingProjects={loadingProjects}
          generating={generating}
          onStartGenerate={handleStartGenerate}
          onOpenProject={handleOpenProject}
          onDeleteProject={handleDeleteProject}
        />

        {generationBanner}

        {toastMsg && (
          <div className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#1C212C] bg-[#11151E] px-4 py-2 text-xs font-medium text-white shadow-xl">
            <Check className="h-3.5 w-3.5 text-[#10A37F]" />
            <span>{toastMsg}</span>
          </div>
        )}
      </div>
    );
  }

  const showSideOnMobile = mobilePane === 'ai' || mobilePane === 'share';
  const showMainOnMobile = mobilePane === 'preview' || mobilePane === 'code';

  // Active Project Workspace — 100% Deep Black Studio (Zero Raw Code Exposed)
  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#050608] text-slate-100">
      {/* Top Studio Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#1C212C] bg-[#090B10] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-300 hover:bg-[#161B26] md:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveProject(null)}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[#1C212C] bg-[#11141D] px-2.5 text-xs font-semibold text-slate-200 transition hover:border-[#2C3545] hover:bg-[#161B26] whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{isBn ? 'সব প্রজেক্ট' : 'Projects'}</span>
          </button>

          <div className="min-w-0 pl-1">
            <div className="flex items-center gap-2">
              <h1 className="font-display truncate text-sm font-bold text-slate-100">
                {activeProject.name}
              </h1>
              <span className="hidden font-mono text-[11px] font-medium text-slate-500 tabular-nums sm:inline">
                v{activeProject.currentVersion}
              </span>
            </div>
          </div>
        </div>

        {/* Center Desktop View Switcher */}
        <div className="hidden items-center gap-1 rounded-xl border border-[#1C212C] bg-[#050608] p-1 md:flex">
          <button
            type="button"
            onClick={() => setMainTab('preview')}
            className={`flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap transition ${
              mainTab === 'preview' ? 'bg-[#161B26] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Eye className="h-3.5 w-3.5 text-[#10A37F]" />
            <span>{isBn ? 'লাইভ রান' : 'Run Live'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMainTab('split')}
            className={`hidden min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition lg:flex ${
              mainTab === 'split' ? 'bg-[#161B26] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5 text-[#10A37F]" />
            <span>{isBn ? 'সিস্টেম + রান' : 'Systems + Run'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMainTab('code')}
            className={`flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap transition ${
              mainTab === 'code' ? 'bg-[#161B26] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FolderTree className="h-3.5 w-3.5 text-[#10A37F]" />
            <span>{isBn ? 'ফাইল ও সিস্টেম' : 'Files & Systems'}</span>
          </button>
        </div>

        {/* Right Actions */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              setSideTab('share');
              setMobilePane('share');
            }}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-[#1C212C] bg-[#11141D] px-2.5 text-xs font-semibold text-slate-200 transition hover:bg-[#161B26] whitespace-nowrap sm:px-3"
          >
            <Download className="h-3.5 w-3.5 text-[#10A37F]" />
            <span>{isBn ? 'ডাউনলোড' : 'Download'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSideTab('share');
              setMobilePane('share');
              if (activeProject.publishStatus !== 'published') {
                void handlePublish();
              }
            }}
            disabled={publishing}
            className="flex h-9 items-center gap-1.5 rounded-xl bg-[#10A37F] px-3 text-xs font-semibold text-white transition hover:bg-[#0D8A6B] disabled:opacity-60 whitespace-nowrap"
          >
            {publishing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudUpload className="h-3.5 w-3.5" />}
            <span>{activeProject.publishStatus === 'published' ? (isBn ? 'লাইভ লিংক' : 'Live') : isBn ? 'পাবলিশ' : 'Publish'}</span>
          </button>
        </div>
      </header>

      {errorMsg && (
        <div className="flex items-center justify-between border-b border-red-900/60 bg-red-950/70 px-4 py-2 text-xs font-medium text-red-200">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Dark Split Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden pb-14 md:pb-0">
        {/* LEFT PANEL (Deep Black) */}
        <aside
          className={`flex h-full w-full shrink-0 flex-col border-r border-[#1C212C] bg-[#090B10] md:w-[360px] lg:w-[390px] ${
            showSideOnMobile ? 'flex' : 'hidden md:flex'
          }`}
        >
          <div className="grid grid-cols-3 border-b border-[#1C212C] bg-[#050608] p-1 text-xs font-semibold">
            {(
              [
                { id: 'ai', label: isBn ? 'AI পরিবর্তন' : 'AI Edit', icon: <Sparkles className="h-3.5 w-3.5" /> },
                { id: 'share', label: isBn ? 'ডাউনলোড ও লাইভ' : 'Download & Live', icon: <Download className="h-3.5 w-3.5" /> },
                { id: 'versions', label: isBn ? 'ভার্সন' : 'Versions', icon: <History className="h-3.5 w-3.5" /> },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSideTab(t.id)}
                className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 py-1 transition ${
                  sideTab === t.id
                    ? 'bg-[#161B26] text-[#34D399]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.icon}
                <span className="truncate">{t.label}</span>
              </button>
            ))}
          </div>

          {/* TAB 1: AI Edit Chat */}
          {sideTab === 'ai' && (
            <div className="flex min-h-0 flex-1 flex-col bg-[#090B10]">
              <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
                {chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-2xl p-3 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'ml-6 border border-[#242C3D] bg-[#161B26] text-slate-100'
                        : 'mr-2 border border-[#1C212C] bg-[#0D1017] text-slate-200'
                    }`}
                  >
                    {msg.role === 'assistant' ? (
                      <MarkdownMessage content={msg.message} />
                    ) : (
                      <p className="whitespace-pre-wrap">{msg.message}</p>
                    )}
                    {msg.changedFiles && msg.changedFiles.length > 0 && (
                      <div className="mt-2.5 space-y-1 border-t border-[#1C212C] pt-2 text-[11px]">
                        <div className="font-semibold text-slate-400">
                          {isBn ? 'আপডেট হওয়া ফাইল ও সিস্টেম:' : 'Updated Files & Systems:'}
                        </div>
                        {msg.changedFiles.slice(0, 6).map((fp) => (
                          <div key={fp} className="flex items-center justify-between gap-2 rounded-md bg-[#07090E] px-2 py-1">
                            <span className="font-mono truncate text-emerald-300">{fp}</span>
                            <span className="truncate text-[10px] text-slate-400">
                              {inferClientSystemLabel(fp, undefined, isBn)}
                            </span>
                          </div>
                        ))}
                        {msg.changedFiles.length > 6 && (
                          <div className="text-[10px] text-slate-500">+{msg.changedFiles.length - 6} more</div>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                {aiEditing && (
                  <div className="flex items-center gap-2 rounded-2xl border border-[#1C212C] bg-[#0D1017] p-3 text-xs text-slate-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#10A37F]" />
                    <span>
                      {isBn
                        ? 'সব ফাইলের সিস্টেম আপডেট ও সিনট্যাক্স যাচাই করা হচ্ছে...'
                        : 'Updating file systems & verifying stability...'}
                    </span>
                  </div>
                )}
                <div ref={chatBottomRef} />
              </div>

              <div className="border-t border-[#1C212C] bg-[#050608] px-3 pt-2.5 pb-2">
                <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1.5">
                  {QUICK_AI_EDITS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setAiPrompt(q)}
                      className="shrink-0 rounded-lg border border-[#1C212C] bg-[#11141D] px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-[#10A37F] hover:text-white"
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAiEditSubmit();
                  }}
                  className="mt-1 flex items-end gap-2"
                >
                  <textarea
                    rows={2}
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleAiEditSubmit();
                      }
                    }}
                    placeholder={
                      isBn
                        ? 'যেকোনো পরিবর্তন বা নতুন ফিচার লিখুন...'
                        : 'Ask AI to change design, add features, or fix anything...'
                    }
                    className="flex-1 resize-none rounded-xl border border-[#1C212C] bg-[#0D1017] p-2.5 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-[#10A37F]"
                  />
                  <button
                    type="submit"
                    disabled={aiEditing || !aiPrompt.trim()}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#10A37F] text-white transition hover:bg-[#0D8A6B] disabled:opacity-50"
                    aria-label="Send AI instruction"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* TAB 2: Download & Publish */}
          {sideTab === 'share' && (
            <div className="flex-1 space-y-4 overflow-y-auto bg-[#090B10] p-4">
              <div className="rounded-xl border border-[#1C212C] bg-[#0D1017] p-3.5">
                <h3 className="font-display text-xs font-bold text-slate-100">
                  {isBn ? '১. নিজের ফোনে ইনস্টল ও সরাসরি ডাউনলোড' : '1. Install on Real Phone & Offline App'}
                </h3>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  {isBn
                    ? 'এক ক্লিকে সম্পূর্ণ অ্যাপ/ওয়েবসাইট ডাউনলোড করুন — এর ভেতরে রিয়েল লোগো আইকন ও মোবাইল হোম স্ক্রিন ইনস্টল সাপোর্ট (PWA) যুক্ত রয়েছে।'
                    : 'One-click download with embedded real vector app icon and Home Screen install manifest for your phone.'}
                </p>
                <div className="mt-3 space-y-2">
                  <button
                    type="button"
                    onClick={() => void handleDownload('standalone')}
                    className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#10A37F] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#0D8A6B]"
                  >
                    <Download className="h-4 w-4" />
                    <span>
                      {activeProject.targetType === 'android'
                        ? isBn
                          ? 'মোবাইল অ্যাপ ডাউনলোড (.HTML)'
                          : 'Download Mobile App (.HTML)'
                        : isBn
                          ? 'ওয়েবসাইট ডাউনলোড (.HTML)'
                          : 'Download Ready Website (.HTML)'}
                    </span>
                  </button>

                  {hasAndroidPreviewFile && (
                    <button
                      type="button"
                      onClick={() => void handleDownload('android-html')}
                      className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[#1C212C] bg-[#161B26] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-[#10A37F]"
                    >
                      <Smartphone className="h-4 w-4 text-[#10A37F]" />
                      <span>{isBn ? 'অ্যান্ড্রয়েড অ্যাপ ডাউনলোড (.HTML)' : 'Download Android App (.HTML)'}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#1C212C] bg-[#0D1017] p-3.5">
                <h3 className="font-display text-xs font-bold text-slate-100">
                  {isBn ? '২. সব ফাইল, আইকন ও ডাটাবেস প্যাকেজ (ZIP)' : '2. Full Files, Icons & DB Bundle (ZIP)'}
                </h3>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  {isBn
                    ? 'ফ্রন্টএন্ড, Node.js ব্যাকএন্ড, SQLite ডাটাবেস, রিয়েল অ্যাপ আইকন, PWA ম্যানিফেস্ট ও অ্যান্ড্রয়েড ফাইল একসাথে ডাউনলোড করুন।'
                    : 'Download complete Frontend, Express Server, SQLite Database, SVG App Icon, Manifest, and Android files together.'}
                </p>
                <div className="mt-3 space-y-2">
                  <button
                    type="button"
                    onClick={() => void handleDownload('full')}
                    className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[#242C3D] bg-[#161B26] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#1E2534]"
                  >
                    <Download className="h-4 w-4" />
                    <span>{isBn ? 'সব ফাইল একসাথে ডাউনলোড (ZIP)' : 'Download Complete Bundle (ZIP)'}</span>
                  </button>

                  {activeProject.targetType !== 'website' && (
                    <button
                      type="button"
                      onClick={() => void handleDownload('android')}
                      className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[#1C212C] bg-[#050608] px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-[#10A37F]"
                    >
                      <Smartphone className="h-4 w-4 text-[#10A37F]" />
                      <span>{isBn ? 'অ্যান্ড্রয়েড Flutter/APK সোর্স (.ZIP)' : 'Download Android Source (.ZIP)'}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#1C212C] bg-[#0D1017] p-3.5">
                <h3 className="font-display text-xs font-bold text-slate-100">
                  {isBn ? '৩. সবার জন্য লাইভ ওয়েবসাইট লিংক' : '3. Live Shareable Link'}
                </h3>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  {isBn
                    ? 'এক ক্লিকে অনলাইনে লাইভ করুন — যে কেউ লিংকে ক্লিক করে মোবাইল বা পিসিতে চালাতে পারবে।'
                    : 'Publish online with one click so anyone can open and use it.'}
                </p>

                <button
                  type="button"
                  onClick={() => void handlePublish()}
                  disabled={publishing}
                  className="mt-3 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[#10A37F]/60 bg-[#10A37F]/15 px-3 py-2 text-xs font-semibold text-[#34D399] transition hover:bg-[#10A37F]/25 disabled:opacity-60"
                >
                  {publishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudUpload className="h-4 w-4" />}
                  <span>
                    {activeProject.publishStatus === 'published'
                      ? isBn
                        ? 'আপডেটসহ পুনরায় পাবলিশ করুন'
                        : 'Republish Updates'
                      : isBn
                        ? 'লাইভ লিংক তৈরি করুন'
                        : 'Publish Live Link'}
                  </span>
                </button>

                {activeProject.publishStatus === 'published' && activeProject.publishUrl && (
                  <div className="mt-3 space-y-2 rounded-xl border border-[#10A37F]/40 bg-[#050608] p-2.5">
                    <div className="break-all rounded-lg border border-[#1C212C] bg-[#0B0D12] p-2 font-mono text-[11px] text-slate-200">
                      {activeProject.publishUrl}
                    </div>
                    <div className="flex gap-2">
                      <a
                        href={activeProject.publishUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#10A37F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0D8A6B]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>{isBn ? 'ওপেন করুন' : 'Open'}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(activeProject.publishUrl);
                          showNotice(isBn ? 'লিংক কপি হয়েছে!' : 'Link copied!');
                        }}
                        className="flex items-center justify-center gap-1 rounded-lg border border-[#1C212C] bg-[#161B26] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-[#1E2534]"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>{isBn ? 'কপি' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {activeProject.targetType !== 'website' && androidDraft && (
                <div className="space-y-2.5 rounded-xl border border-[#1C212C] bg-[#0D1017] p-3.5">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl text-xs font-extrabold text-white ring-1 ring-white/20"
                      style={{
                        background: `linear-gradient(135deg, ${androidDraft.iconColor || '#10A37F'} 0%, #090D16 100%)`,
                      }}
                    >
                      <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full opacity-30" fill="none">
                        <path d="M20 5L32 10.5V20C32 27.5 26.8 32.8 20 35C13.2 32.8 8 27.5 8 20V10.5L20 5Z" stroke="#FFFFFF" strokeWidth="1.6" />
                      </svg>
                      <span className="relative">{androidDraft.iconSymbol || 'MA'}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-slate-100">{androidDraft.appName}</div>
                      <div className="font-mono truncate text-[10px] text-slate-500">{androidDraft.packageName}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={androidDraft.appName}
                      onChange={(e) => setAndroidDraft((d) => (d ? { ...d, appName: e.target.value } : d))}
                      placeholder="App Name"
                      className="rounded-lg border border-[#1C212C] bg-[#050608] px-2.5 py-1.5 text-xs text-slate-100"
                    />
                    <input
                      type="text"
                      maxLength={2}
                      value={androidDraft.iconSymbol}
                      onChange={(e) =>
                        setAndroidDraft((d) => (d ? { ...d, iconSymbol: e.target.value.toUpperCase() } : d))
                      }
                      placeholder="MA"
                      className="rounded-lg border border-[#1C212C] bg-[#050608] px-2.5 py-1.5 text-center font-mono text-xs font-bold uppercase text-white"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {['#10A37F', '#2563EB', '#7C3AED', '#DC2626', '#D97706'].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAndroidDraft((d) => (d ? { ...d, iconColor: c } : d))}
                          className={`h-5 w-5 rounded-full border ${
                            androidDraft.iconColor === c ? 'border-white scale-110' : 'border-transparent'
                          }`}
                          style={{ backgroundColor: c }}
                          aria-label={`Color ${c}`}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSaveAndroidSettings()}
                      disabled={savingAndroid}
                      className="rounded-lg bg-[#161B26] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#10A37F] disabled:opacity-50"
                    >
                      {savingAndroid ? '...' : isBn ? 'সেভ আইকন' : 'Save Icon'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Version History */}
          {sideTab === 'versions' && (
            <div className="flex-1 space-y-2.5 overflow-y-auto bg-[#090B10] p-4">
              <div className="mb-2">
                <h3 className="font-display text-sm font-bold text-slate-100">
                  {isBn ? 'ভার্সন হিস্ট্রি' : 'Version History'}
                </h3>
                <p className="text-xs text-slate-400">
                  {isBn
                    ? 'প্রয়োজন হলে এক ক্লিকে আগের অবস্থায় ফিরে যান।'
                    : 'Restore any previous version in one click.'}
                </p>
              </div>
              {versions.map((ver) => (
                <div
                  key={ver.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#1C212C] bg-[#0D1017] p-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                      <span className="font-mono text-[#10A37F] tabular-nums">v{ver.versionNumber}</span>
                      <span className="truncate">{ver.label}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                      {new Date(ver.createdAt).toLocaleString()} · {ver.fileCount} files
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRestoreVersion(ver.id, ver.versionNumber)}
                    className="flex shrink-0 items-center gap-1 rounded-lg border border-[#1C212C] bg-[#161B26] px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-[#10A37F] hover:text-[#34D399]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{isBn ? 'রিস্টোর' : 'Restore'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* RIGHT PANEL: File & System Inspector + Live Runner (ZERO RAW CODE) */}
        <section
          className={`flex min-w-0 flex-1 flex-col bg-[#050608] ${
            showMainOnMobile ? 'flex' : 'hidden md:flex'
          }`}
        >
          {/* Toolbar Strip */}
          <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[#1C212C] bg-[#090B10] px-3">
            {mainTab === 'preview' ? (
              <>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('desktop')}
                    className={`flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition ${
                      previewDevice === 'desktop'
                        ? 'bg-[#161B26] text-white'
                        : 'text-slate-400 hover:bg-[#11141D] hover:text-slate-200'
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    <span>{isBn ? 'ডেস্কটপ' : 'Desktop'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('mobile')}
                    className={`flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition ${
                      previewDevice === 'mobile'
                        ? 'bg-[#161B26] text-white'
                        : 'text-slate-400 hover:bg-[#11141D] hover:text-slate-200'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    <span>{isBn ? 'ফোন' : 'Phone'}</span>
                  </button>

                  {hasAndroidPreviewFile && (
                    <div className="ml-1 flex items-center gap-1 rounded-lg border border-[#1C212C] bg-[#050608] p-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewTargetEntry('index.html');
                          setPreviewDevice('desktop');
                        }}
                        className={`flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition ${
                          previewTargetEntry !== 'android_preview.html'
                            ? 'bg-[#161B26] text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Globe className="h-3 w-3" />
                        <span>{isBn ? 'ওয়েবসাইট' : 'Website'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewTargetEntry('android_preview.html');
                          setPreviewDevice('mobile');
                        }}
                        className={`flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold transition ${
                          previewTargetEntry === 'android_preview.html'
                            ? 'bg-[#161B26] text-[#34D399]'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Smartphone className="h-3 w-3" />
                        <span>{isBn ? 'অ্যাপ রান' : 'App Run'}</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleResetRuntimeData()}
                    className="hidden h-8 items-center gap-1 rounded-lg border border-[#1C212C] bg-[#11141D] px-2 text-[11px] font-medium text-slate-300 hover:border-[#2C3545] hover:text-white sm:flex"
                    title={isBn ? 'অ্যাপের সেভ ডাটা রিসেট' : 'Reset app saved data'}
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>{isBn ? 'ডাটা রিসেট' : 'Reset Data'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewError(null);
                      setPreviewRefreshKey((k) => k + 1);
                    }}
                    className="flex h-8 items-center gap-1 rounded-lg border border-[#1C212C] bg-[#11141D] px-2.5 text-xs font-medium text-slate-200 hover:border-[#2C3545]"
                    title="Refresh"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{isBn ? 'রিফ্রেশ' : 'Reload'}</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex min-w-0 items-center gap-2">
                  <FolderTree className="h-4 w-4 shrink-0 text-[#10A37F]" />
                  <span className="font-mono truncate text-xs font-semibold text-slate-200">
                    {activeFile?.path || 'index.html'}
                  </span>
                  {activeFileMeta && (
                    <span className="hidden truncate text-[11px] text-slate-400 sm:inline">
                      · {activeFileMeta.label}
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSideTab('ai');
                      setMobilePane('ai');
                      setAiPrompt(
                        isBn
                          ? `${activeFile?.path || 'এই'} ফাইলের সিস্টেমটি আরও উন্নত করো:`
                          : `Upgrade features in ${activeFile?.path}: `
                      );
                    }}
                    className="flex h-8 items-center gap-1 rounded-lg border border-[#1C212C] bg-[#11141D] px-2.5 text-xs font-medium text-slate-200 hover:border-[#10A37F] hover:text-[#34D399]"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#10A37F]" />
                    <span>{isBn ? 'AI আপডেট' : 'AI Upgrade'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMainTab('preview');
                      setMobilePane('preview');
                      setPreviewRefreshKey((k) => k + 1);
                    }}
                    className="flex h-8 items-center gap-1 rounded-lg bg-[#10A37F] px-3 text-xs font-semibold text-white transition hover:bg-[#0D8A6B]"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>{isBn ? 'রান করুন' : 'Run'}</span>
                  </button>
                </div>
              </>
            )}
          </div>

          {previewError && (mainTab === 'preview' || mainTab === 'split') && (
            <div className="flex items-center justify-between gap-3 border-b border-amber-900/60 bg-amber-950/60 px-4 py-2 text-xs text-amber-200">
              <div className="flex min-w-0 items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                <span className="truncate font-mono">{previewError}</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  void handleAiEditSubmit(
                    `এই runtime error-টি ঠিক করো এবং কোডটি নিরাপদ করো: ${previewError}`,
                    'fix-error'
                  )
                }
                disabled={aiEditing}
                className="shrink-0 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
              >
                {isBn ? 'AI দিয়ে ঠিক করুন' : 'Auto-Fix'}
              </button>
            </div>
          )}

          {/* Main Area: Live Runner / Split Architecture + Runner / Full File & System Inspector */}
          {mainTab === 'preview' ? (
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#050608] p-2 sm:p-4">
              {renderLiveRunner()}
            </div>
          ) : mainTab === 'split' ? (
            <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-2">
              <div className="flex min-h-0 flex-col overflow-hidden border-r border-[#1C212C]">
                <div className="max-h-44 shrink-0 overflow-y-auto border-b border-[#1C212C] bg-[#090B10] p-2">
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {activeProject.files.map((f) => {
                      const active = f.path === activeFile?.path;
                      const meta = getFileSystemMeta(f, isBn);
                      const FileIcon = meta.Icon;
                      return (
                        <button
                          key={f.path}
                          type="button"
                          onClick={() => setActiveFilePath(f.path)}
                          className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition ${
                            active
                              ? 'border-[#10A37F]/60 bg-[#10A37F]/15 text-white'
                              : 'border-[#1C212C] bg-[#0B0D12] text-slate-300 hover:border-[#2C3545]'
                          }`}
                        >
                          <FileIcon className="h-3.5 w-3.5 shrink-0" style={{ color: meta.accent }} />
                          <div className="min-w-0 flex-1">
                            <div className="font-mono truncate text-[11px] font-semibold">{f.path}</div>
                            <div className="truncate text-[10px] text-slate-400">{meta.label}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
                {renderSystemDetailPane()}
              </div>
              <div className="flex min-h-0 items-center justify-center overflow-auto bg-[#050608] p-3">
                {renderLiveRunner()}
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#040507] sm:flex-row">
              {/* File & System Explorer (Zero Raw Code) */}
              <div className="max-h-60 shrink-0 overflow-y-auto border-b border-[#1C212C] bg-[#080A0F] sm:max-h-none sm:w-72 sm:border-r sm:border-b-0">
                <div className="flex items-center gap-1.5 border-b border-[#1C212C] px-3 py-2.5 text-[11px] font-bold tracking-wide text-slate-300">
                  <FolderTree className="h-3.5 w-3.5 text-[#10A37F]" />
                  <span>{isBn ? 'ফাইল ও সিস্টেমসমূহ' : 'Files & Systems'}</span>
                  <span className="font-mono text-slate-500 tabular-nums">({activeProject.files.length})</span>
                  <button
                    type="button"
                    onClick={() => setCreatingModule((v) => !v)}
                    className="ml-auto flex h-6 w-6 items-center justify-center rounded-md border border-[#1C212C] bg-[#11141D] text-slate-300 hover:border-[#10A37F] hover:text-[#34D399]"
                    title={isBn ? 'নতুন মডিউল/ফাইল যোগ' : 'Add new module'}
                    aria-label="Add module"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {creatingModule && (
                  <form
                    onSubmit={handleRequestNewModule}
                    className="flex items-center gap-1 border-b border-[#1C212C] bg-[#0B0D12] p-2"
                  >
                    <input
                      type="text"
                      value={newModuleName}
                      onChange={(e) => setNewModuleName(e.target.value)}
                      placeholder={isBn ? 'যেমন: booking.html / পেমেন্ট' : 'e.g. booking.html'}
                      className="min-w-0 flex-1 rounded-md border border-[#1C212C] bg-[#040507] px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-[#10A37F]"
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="rounded-md bg-[#10A37F] px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      +
                    </button>
                  </form>
                )}

                <div className="space-y-1 p-2">
                  {activeProject.files.map((f) => {
                    const active = f.path === activeFile?.path;
                    const meta = getFileSystemMeta(f, isBn);
                    const FileIcon = meta.Icon;
                    return (
                      <div
                        key={f.path}
                        className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 transition ${
                          active
                            ? 'border-[#10A37F]/60 bg-[#10A37F]/12 text-white'
                            : 'border-transparent text-slate-300 hover:border-[#1C212C] hover:bg-[#11151E]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveFilePath(f.path)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <span
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10"
                            style={{ backgroundColor: `${meta.accent}18` }}
                          >
                            <FileIcon className="h-3.5 w-3.5" style={{ color: meta.accent }} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="font-mono truncate text-[11px] font-semibold text-slate-100">
                              {f.path}
                            </div>
                            <div className="truncate text-[10px] text-slate-400">{meta.label}</div>
                          </div>
                        </button>
                        {activeProject.files.length > 1 && f.path !== activeProject.entryHtml && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteFile(f.path)}
                            className="hidden h-6 w-6 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-red-950/60 hover:text-red-400 group-hover:flex"
                            title={isBn ? 'ফাইল সরান' : 'Remove file'}
                            aria-label={`Remove ${f.path}`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* System Architecture Details (NO RAW CODE) */}
              {renderSystemDetailPane()}
            </div>
          )}
        </section>
      </div>

      {/* Dark Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Developer Mobile Navigation"
        className="fixed right-0 bottom-0 left-0 z-30 grid h-14 grid-cols-4 border-t border-[#1C212C] bg-[#090B10]/95 backdrop-blur-md md:hidden"
      >
        <button
          type="button"
          onClick={() => {
            setMainTab('preview');
            setMobilePane('preview');
          }}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
            mobilePane === 'preview' ? 'text-[#34D399]' : 'text-slate-400'
          }`}
        >
          <Eye className="h-5 w-5" />
          <span>{isBn ? 'লাইভ রান' : 'Run'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMainTab('code');
            setMobilePane('code');
          }}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
            mobilePane === 'code' ? 'text-[#34D399]' : 'text-slate-400'
          }`}
        >
          <Layers className="h-5 w-5" />
          <span>{isBn ? 'ফাইল/সিস্টেম' : 'Systems'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSideTab('ai');
            setMobilePane('ai');
          }}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
            mobilePane === 'ai' ? 'text-[#34D399]' : 'text-slate-400'
          }`}
        >
          <Sparkles className="h-5 w-5" />
          <span>{isBn ? 'AI এডিট' : 'AI Edit'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSideTab('share');
            setMobilePane('share');
          }}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
            mobilePane === 'share' ? 'text-[#34D399]' : 'text-slate-400'
          }`}
        >
          <Download className="h-5 w-5" />
          <span>{isBn ? 'ডাউনলোড' : 'Download'}</span>
        </button>
      </nav>

      {generationBanner}

      {toastMsg && (
        <div className="fixed bottom-16 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#1C212C] bg-[#11151E] px-4 py-2 text-xs font-medium text-white shadow-xl md:bottom-6">
          <Check className="h-3.5 w-3.5 text-[#10A37F]" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
};
