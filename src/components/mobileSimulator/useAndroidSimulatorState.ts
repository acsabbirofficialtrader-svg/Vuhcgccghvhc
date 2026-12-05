import { useCallback, useEffect, useState } from 'react';
import type { BuilderProject } from '../../types';
import { BUILTIN_APP_MAP } from './androidIcons';
import type {
  AndroidSimulatorState,
  BuiltinAppId,
  InstalledGeneratedApp,
  OpenAppTask,
  SimAlarm,
  SimCalendarEvent,
  SimCallLog,
  SimContact,
  SimEmail,
  SimFileItem,
  SimNotification,
  SimPhoto,
  SimSettings,
  SimSmsThread,
  WallpaperPreset,
  WallpaperPresetId,
} from './androidTypes';

const SIM_STORAGE_KEY = 'mafia_android_sim_v1';
const APP_STORAGE_PREFIX = 'mafia_sim_app_';

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  {
    id: 'emerald-night',
    nameBn: 'এমেরাল্ড নাইট',
    nameEn: 'Emerald Night',
    accentColor: '#10A37F',
    cssBackground:
      'radial-gradient(circle at 26% 16%, rgba(16,163,127,0.34), transparent 52%), radial-gradient(circle at 82% 76%, rgba(14,165,233,0.22), transparent 55%), linear-gradient(175deg, #061016 0%, #04070B 55%, #020305 100%)',
  },
  {
    id: 'obsidian-blue',
    nameBn: 'অবসিডিয়ান ব্লু',
    nameEn: 'Obsidian Blue',
    accentColor: '#3B82F6',
    cssBackground:
      'radial-gradient(circle at 75% 20%, rgba(59,130,246,0.34), transparent 50%), radial-gradient(circle at 20% 80%, rgba(99,102,241,0.26), transparent 52%), linear-gradient(175deg, #070B18 0%, #04060D 100%)',
  },
  {
    id: 'aurora-slate',
    nameBn: 'অরোরা গ্লো',
    nameEn: 'Aurora Glow',
    accentColor: '#14B8A6',
    cssBackground:
      'radial-gradient(circle at 30% 25%, rgba(20,184,166,0.32), transparent 48%), radial-gradient(circle at 72% 48%, rgba(168,85,247,0.24), transparent 52%), linear-gradient(180deg, #090D16 0%, #040508 100%)',
  },
  {
    id: 'crimson-noir',
    nameBn: 'ক্রিমসন নয়ার',
    nameEn: 'Crimson Noir',
    accentColor: '#F43F5E',
    cssBackground:
      'radial-gradient(circle at 35% 22%, rgba(244,63,94,0.28), transparent 50%), radial-gradient(circle at 75% 75%, rgba(245,158,11,0.18), transparent 50%), linear-gradient(180deg, #11060A 0%, #050305 100%)',
  },
  {
    id: 'mint-prism',
    nameBn: 'মিন্ট প্রিজম',
    nameEn: 'Mint Prism',
    accentColor: '#34D399',
    cssBackground:
      'radial-gradient(circle at 50% 20%, rgba(52,211,153,0.3), transparent 55%), linear-gradient(160deg, #061814 0%, #081219 55%, #040609 100%)',
  },
  {
    id: 'pure-oled',
    nameBn: 'পিওর OLED কালো',
    nameEn: 'Pure OLED Black',
    accentColor: '#10A37F',
    cssBackground: 'linear-gradient(180deg, #030406 0%, #000000 100%)',
  },
];

function makeSampleSvgPhoto(title: string, c1: string, c2: string, accent: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="400" height="300" fill="url(#g)"/>
    <circle cx="310" cy="72" r="34" fill="${accent}" opacity="0.85"/>
    <path d="M0 215 Q95 145 190 205 T400 185 L400 300 L0 300 Z" fill="rgba(0,0,0,0.38)"/>
    <path d="M0 245 Q130 190 265 240 T400 225 L400 300 L0 300 Z" fill="rgba(0,0,0,0.62)"/>
    <text x="24" y="276" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="14" font-weight="700" opacity="0.9">${title}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function getTodayDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function createDefaultSimulatorState(language: 'bn' | 'en' = 'bn'): AndroidSimulatorState {
  const now = Date.now();
  const today = getTodayDateStr();

  const initialNotifs: SimNotification[] = [
    {
      id: 'notif-welcome',
      appId: 'playstore',
      appName: 'Mafia Phone OS',
      title: language === 'bn' ? 'অ্যান্ড্রয়েড সিমুলেটর প্রস্তুত' : 'Android Simulator Ready',
      body:
        language === 'bn'
          ? 'সব বিল্ট-ইন অ্যাপ ও AI প্রজেক্ট ইনস্টলার এখন সচল।'
          : 'All built-in apps and AI app installer are active.',
      timestamp: now - 120000,
      read: false,
    },
    {
      id: 'notif-gmail-1',
      appId: 'gmail',
      appName: 'Gmail',
      title: 'Mafia Cloud Build',
      body:
        language === 'bn'
          ? 'আপনার মোবাইল প্রজেক্ট রিয়েল-টাইম টেস্টিংয়ের জন্য তৈরি।'
          : 'Your mobile project is ready for live testing.',
      timestamp: now - 540000,
      read: false,
    },
  ];

  const defaultSettings: SimSettings = {
    brightness: 100,
    wallpaper: 'emerald-night',
    soundMode: 'sound',
    volumeLevel: 80,
    dndEnabled: false,
    wifiEnabled: true,
    wifiNetwork: 'Mafia-5G-Studio',
    bluetoothEnabled: true,
    batterySaver: false,
    batteryPercent: 94,
    lockScreenEnabled: true,
    pinEnabled: false,
    pinCode: '1234',
    language,
    timeFormat: '12h',
    notificationsEnabled: true,
    darkTheme: true,
  };

  const contacts: SimContact[] = [
    {
      id: 'c-1',
      name: 'তানভীর আহমেদ',
      phone: '+880 1712-450112',
      email: 'tanvir.dev@example.com',
      company: 'Dhaka Studio',
      avatarColor: '#10A37F',
    },
    {
      id: 'c-2',
      name: 'নুসরাত জাহান',
      phone: '+880 1819-782340',
      email: 'nusrat.ui@example.com',
      company: 'Design Lab',
      avatarColor: '#3B82F6',
    },
    {
      id: 'c-3',
      name: 'রাফি ইসলাম',
      phone: '+880 1911-334901',
      email: 'rafi.cloud@example.com',
      company: 'Cloud Ops',
      avatarColor: '#8B5CF6',
    },
    {
      id: 'c-4',
      name: 'সাদিয়া রহমান',
      phone: '+880 1614-905521',
      email: 'sadia@example.com',
      company: 'Product QA',
      avatarColor: '#EC4899',
    },
  ];

  const smsThreads: SimSmsThread[] = [
    {
      id: 'sms-1',
      contactName: 'তানভীর আহমেদ',
      phone: '+880 1712-450112',
      messages: [
        {
          id: 'm-1',
          sender: 'them',
          text: 'নতুন ওয়েবসাইট ও অ্যাপের মোবাইল টেস্ট কেমন চলছে?',
          timestamp: now - 3600000,
        },
        {
          id: 'm-2',
          sender: 'me',
          text: 'একদম রিয়েলিস্টিক চলছে! এখনই অ্যাপ ইনস্টল করে চেক করছি।',
          timestamp: now - 1800000,
        },
      ],
    },
    {
      id: 'sms-2',
      contactName: 'নুসরাত জাহান',
      phone: '+880 1819-782340',
      messages: [
        {
          id: 'm-3',
          sender: 'them',
          text: 'হোম স্ক্রিন আইকন আর ডার্ক মোড দেখতে চমৎকার হয়েছে।',
          timestamp: now - 7200000,
        },
      ],
    },
  ];

  const emails: SimEmail[] = [
    {
      id: 'em-1',
      folder: 'inbox',
      fromName: 'Android Developer Console',
      fromEmail: 'builds@mafiastudio.dev',
      toEmail: 'developer@phone.local',
      subject: 'App Testing Environment Active',
      body:
        'Your sandboxed mobile runtime is active. Generated projects can be installed directly onto the simulator Home Screen with isolated storage and splash screen support.',
      timestamp: now - 600000,
      unread: true,
    },
    {
      id: 'em-2',
      folder: 'inbox',
      fromName: 'নুসরাত জাহান',
      fromEmail: 'nusrat.ui@example.com',
      toEmail: 'developer@phone.local',
      subject: 'UI/UX স্প্রিন্ট আপডেট',
      body: 'মোবাইল রেসপন্সিভ গ্রিড, নেভিগেশন বার ও ডার্ক থিমের রিভিউ সম্পন্ন হয়েছে।',
      timestamp: now - 5400000,
      unread: false,
    },
    {
      id: 'em-3',
      folder: 'starred',
      fromName: 'Cloud Backup',
      fromEmail: 'sync@mafiastudio.dev',
      toEmail: 'developer@phone.local',
      subject: 'Storage Isolation Enabled',
      body: 'Every installed application uses its own isolated namespace to protect user and system data.',
      timestamp: now - 14400000,
      unread: false,
    },
  ];

  const alarms: SimAlarm[] = [
    { id: 'al-1', time24: '06:30', label: 'ফজর ও সকালের প্রস্তুতি', enabled: true, days: ['Everyday'] },
    { id: 'al-2', time24: '10:00', label: 'টিম ডেভেলপমেন্ট স্ট্যান্ডআপ', enabled: true, days: ['Sun', 'Tue', 'Thu'] },
    { id: 'al-3', time24: '22:30', label: 'রাতের কোড রিভিউ', enabled: false, days: ['Weekdays'] },
  ];

  const calendarEvents: SimCalendarEvent[] = [
    { id: 'ev-1', dateStr: today, title: 'অ্যাপ প্রিভিউ ও QA টেস্টিং', time: '15:00', color: '#10A37F' },
    { id: 'ev-2', dateStr: today, title: 'নতুন ফিচার ডেপ্লয়মেন্ট', time: '20:00', color: '#3B82F6' },
  ];

  const photos: SimPhoto[] = [
    {
      id: 'ph-1',
      title: 'Dhaka Skyline Sunset',
      dataUrl: makeSampleSvgPhoto('Dhaka Dusk', '#0F172A', '#1E3A8A', '#F59E0B'),
      createdAt: now - 86400000,
      source: 'gallery',
    },
    {
      id: 'ph-2',
      title: 'Emerald Valley',
      dataUrl: makeSampleSvgPhoto('Emerald Valley', '#064E3B', '#0F172A', '#34D399'),
      createdAt: now - 43200000,
      source: 'gallery',
    },
    {
      id: 'ph-3',
      title: 'Night Metro',
      dataUrl: makeSampleSvgPhoto('Night Metro', '#1E1B4B', '#090D16', '#EC4899'),
      createdAt: now - 21600000,
      source: 'gallery',
    },
  ];

  const files: SimFileItem[] = [
    {
      id: 'fl-1',
      name: 'release-notes.txt',
      folder: 'Documents',
      sizeLabel: '4.2 KB',
      mimeType: 'text/plain',
      previewText: 'Android Simulator OS v14.0\n- Real navigation buttons (Back / Home / Recents)\n- Isolated AI App Runner\n- 16 Built-in interactive apps',
      createdAt: now - 900000,
    },
    {
      id: 'fl-2',
      name: 'dhaka-dusk.svg',
      folder: 'DCIM',
      sizeLabel: '18.4 KB',
      mimeType: 'image/svg+xml',
      dataUrl: photos[0].dataUrl,
      createdAt: now - 86400000,
    },
  ];

  const callLogs: SimCallLog[] = [
    {
      id: 'cl-1',
      name: 'তানভীর আহমেদ',
      phone: '+880 1712-450112',
      type: 'outgoing',
      durationSec: 185,
      timestamp: now - 2400000,
    },
    {
      id: 'cl-2',
      name: 'নুসরাত জাহান',
      phone: '+880 1819-782340',
      type: 'incoming',
      durationSec: 94,
      timestamp: now - 7800000,
    },
  ];

  return {
    locked: false,
    homePage: 0,
    installedApps: [],
    openTasks: [],
    activeTaskKey: null,
    notifications: initialNotifs,
    notificationHistory: [...initialNotifs],
    contacts,
    smsThreads,
    emails,
    alarms,
    calendarEvents,
    photos,
    files,
    callLogs,
    chromeBookmarks: [
      {
        id: 'bm-1',
        title: 'AI Builder Live Workspace',
        url: 'https://mafiastudio.local/app',
        description: 'Run your currently generated website inside mobile Chrome.',
      },
      {
        id: 'bm-2',
        title: 'Android Developer Docs',
        url: 'https://developer.android.com',
        description: 'Material 3 & mobile UX guidelines.',
      },
      {
        id: 'bm-3',
        title: 'MDN Web Docs',
        url: 'https://developer.mozilla.org',
        description: 'HTML5, CSS3 & Modern JavaScript reference.',
      },
    ],
    settings: defaultSettings,
  };
}

function loadSimulatorState(defaultLanguage: 'bn' | 'en'): AndroidSimulatorState {
  const fallback = createDefaultSimulatorState(defaultLanguage);
  try {
    const raw = window.localStorage.getItem(SIM_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AndroidSimulatorState>;
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      ...fallback,
      ...parsed,
      // Always start unlocked inside dev preview for fast immediate testing unless lock screen toggled explicitly during session
      locked: typeof parsed.locked === 'boolean' ? parsed.locked : false,
      settings: {
        ...fallback.settings,
        ...(parsed.settings || {}),
      },
      installedApps: Array.isArray(parsed.installedApps) ? parsed.installedApps : [],
      openTasks: Array.isArray(parsed.openTasks) ? parsed.openTasks : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : fallback.notifications,
      notificationHistory: Array.isArray(parsed.notificationHistory)
        ? parsed.notificationHistory
        : fallback.notificationHistory,
      contacts: Array.isArray(parsed.contacts) && parsed.contacts.length > 0 ? parsed.contacts : fallback.contacts,
      smsThreads: Array.isArray(parsed.smsThreads) && parsed.smsThreads.length > 0 ? parsed.smsThreads : fallback.smsThreads,
      emails: Array.isArray(parsed.emails) && parsed.emails.length > 0 ? parsed.emails : fallback.emails,
      alarms: Array.isArray(parsed.alarms) && parsed.alarms.length > 0 ? parsed.alarms : fallback.alarms,
      calendarEvents: Array.isArray(parsed.calendarEvents) ? parsed.calendarEvents : fallback.calendarEvents,
      photos: Array.isArray(parsed.photos) && parsed.photos.length > 0 ? parsed.photos : fallback.photos,
      files: Array.isArray(parsed.files) && parsed.files.length > 0 ? parsed.files : fallback.files,
      callLogs: Array.isArray(parsed.callLogs) ? parsed.callLogs : fallback.callLogs,
      chromeBookmarks:
        Array.isArray(parsed.chromeBookmarks) && parsed.chromeBookmarks.length > 0
          ? parsed.chromeBookmarks
          : fallback.chromeBookmarks,
    };
  } catch {
    return fallback;
  }
}

export function getIsolatedAppStorage(appId: string): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(`${APP_STORAGE_PREFIX}${appId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof k === 'string' && typeof v === 'string') {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function setIsolatedAppStorage(appId: string, data: Record<string, string>): void {
  try {
    window.localStorage.setItem(`${APP_STORAGE_PREFIX}${appId}`, JSON.stringify(data));
  } catch {
    // ignore quota issues
  }
}

export function clearIsolatedAppStorage(appId: string): void {
  try {
    window.localStorage.removeItem(`${APP_STORAGE_PREFIX}${appId}`);
  } catch {
    // ignore
  }
}

export function projectToInstalledApp(project: BuilderProject): InstalledGeneratedApp {
  const svgFile = project.files.find((f) => f.path === 'assets/icon/app_icon.svg');
  let iconSvgDataUrl: string | null = null;
  if (svgFile?.content && svgFile.content.includes('<svg')) {
    try {
      iconSvgDataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svgFile.content)}`;
    } catch {
      iconSvgDataUrl = null;
    }
  }
  const hasAndroidPreview = project.files.some((f) => f.path === 'android_preview.html');
  return {
    id: project.id,
    name: project.androidConfig.appName || project.name,
    packageName: project.androidConfig.packageName || 'com.mafiaai.app',
    description: project.description || project.promptSpec?.description || 'AI Generated Mobile App',
    iconColor: project.androidConfig.iconColor || '#10A37F',
    iconSymbol: (project.androidConfig.iconSymbol || project.name.slice(0, 2) || 'MA').toUpperCase(),
    iconSvgDataUrl,
    files: project.files,
    entryHtml: hasAndroidPreview ? 'android_preview.html' : project.entryHtml || 'index.html',
    version: project.currentVersion,
    installedAt: Date.now(),
  };
}

export function useAndroidSimulatorState(defaultLanguage: 'bn' | 'en') {
  const [state, setState] = useState<AndroidSimulatorState>(() => loadSimulatorState(defaultLanguage));

  useEffect(() => {
    try {
      window.localStorage.setItem(SIM_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state]);

  const updateSettings = useCallback((patch: Partial<SimSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
      },
    }));
  }, []);

  const setLocked = useCallback((locked: boolean) => {
    setState((prev) => ({ ...prev, locked }));
  }, []);

  const setHomePage = useCallback((page: number) => {
    setState((prev) => ({ ...prev, homePage: Math.max(0, Math.min(1, page)) }));
  }, []);

  const pushNotification = useCallback(
    (notif: Omit<SimNotification, 'id' | 'timestamp' | 'read'>) => {
      setState((prev) => {
        if (!prev.settings.notificationsEnabled || prev.settings.dndEnabled) {
          const histOnly: SimNotification = {
            ...notif,
            id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: Date.now(),
            read: true,
          };
          return {
            ...prev,
            notificationHistory: [histOnly, ...prev.notificationHistory].slice(0, 40),
          };
        }
        const entry: SimNotification = {
          ...notif,
          id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: Date.now(),
          read: false,
        };
        return {
          ...prev,
          notifications: [entry, ...prev.notifications].slice(0, 20),
          notificationHistory: [entry, ...prev.notificationHistory].slice(0, 40),
        };
      });
    },
    []
  );

  const dismissNotification = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.filter((n) => n.id !== id),
    }));
  }, []);

  const clearNotifications = useCallback(() => {
    setState((prev) => ({
      ...prev,
      notifications: [],
    }));
  }, []);

  const openBuiltinApp = useCallback((id: BuiltinAppId) => {
    setState((prev) => {
      const meta = BUILTIN_APP_MAP[id];
      const title = prev.settings.language === 'bn' ? meta.nameBn : meta.nameEn;
      const taskKey = `builtin:${id}`;
      const filtered = prev.openTasks.filter((t) => t.taskKey !== taskKey);
      const nextTask: OpenAppTask = {
        taskKey,
        kind: 'builtin',
        id,
        title,
        subtitle: 'Android System App',
        lastOpenedAt: Date.now(),
      };
      return {
        ...prev,
        locked: false,
        activeTaskKey: taskKey,
        openTasks: [nextTask, ...filtered].slice(0, 12),
      };
    });
  }, []);

  const openGeneratedApp = useCallback((app: InstalledGeneratedApp) => {
    setState((prev) => {
      const taskKey = `generated:${app.id}`;
      const filtered = prev.openTasks.filter((t) => t.taskKey !== taskKey);
      const nextTask: OpenAppTask = {
        taskKey,
        kind: 'generated',
        id: app.id,
        title: app.name,
        subtitle: app.packageName,
        lastOpenedAt: Date.now(),
      };
      return {
        ...prev,
        locked: false,
        activeTaskKey: taskKey,
        openTasks: [nextTask, ...filtered].slice(0, 12),
      };
    });
  }, []);

  const goHome = useCallback(() => {
    setState((prev) => ({
      ...prev,
      activeTaskKey: null,
    }));
  }, []);

  const closeTask = useCallback((taskKey: string) => {
    setState((prev) => ({
      ...prev,
      openTasks: prev.openTasks.filter((t) => t.taskKey !== taskKey),
      activeTaskKey: prev.activeTaskKey === taskKey ? null : prev.activeTaskKey,
    }));
  }, []);

  const clearAllTasks = useCallback(() => {
    setState((prev) => ({
      ...prev,
      openTasks: [],
      activeTaskKey: null,
    }));
  }, []);

  const installProjectApp = useCallback(
    (project: BuilderProject, autoOpen = true) => {
      const app = projectToInstalledApp(project);
      // Seed isolated app storage if empty so installed app starts with latest build runtimeData snapshot
      const existingStorage = getIsolatedAppStorage(app.id);
      if (Object.keys(existingStorage).length === 0 && project.runtimeData && Object.keys(project.runtimeData).length > 0) {
        setIsolatedAppStorage(app.id, project.runtimeData);
      }
      setState((prev) => {
        const others = prev.installedApps.filter((a) => a.id !== app.id);
        const taskKey = `generated:${app.id}`;
        const otherTasks = prev.openTasks.filter((t) => t.taskKey !== taskKey);
        const nextTask: OpenAppTask = {
          taskKey,
          kind: 'generated',
          id: app.id,
          title: app.name,
          subtitle: app.packageName,
          lastOpenedAt: Date.now(),
        };
        const notif: SimNotification = {
          id: `n-inst-${Date.now()}`,
          appId: 'playstore',
          appName: 'App Installer',
          title: app.name,
          body:
            prev.settings.language === 'bn'
              ? `সফলভাবে ইনস্টল হয়েছে (v${app.version})`
              : `Installed successfully (v${app.version})`,
          timestamp: Date.now(),
          read: false,
        };
        const appFile: SimFileItem = {
          id: `apk-${app.id}`,
          name: `${app.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'app'}-v${app.version}.apk`,
          folder: 'Apps',
          sizeLabel: `${Math.max(120, Math.round(JSON.stringify(app.files).length / 1024) + 180)} KB`,
          mimeType: 'application/vnd.android.package-archive',
          previewText: `${app.name}\nPackage: ${app.packageName}\nVersion: v${app.version}\n${app.description}`,
          createdAt: Date.now(),
        };
        return {
          ...prev,
          locked: false,
          installedApps: [app, ...others],
          openTasks: autoOpen ? [nextTask, ...otherTasks].slice(0, 12) : prev.openTasks,
          activeTaskKey: autoOpen ? taskKey : prev.activeTaskKey,
          notifications: prev.settings.notificationsEnabled
            ? [notif, ...prev.notifications].slice(0, 20)
            : prev.notifications,
          notificationHistory: [notif, ...prev.notificationHistory].slice(0, 40),
          files: [appFile, ...prev.files.filter((f) => f.id !== appFile.id)],
        };
      });
      return app;
    },
    []
  );

  const uninstallApp = useCallback((appId: string) => {
    clearIsolatedAppStorage(appId);
    setState((prev) => {
      const removed = prev.installedApps.find((a) => a.id === appId);
      const taskKey = `generated:${appId}`;
      const notif: SimNotification | null = removed
        ? {
            id: `n-uninst-${Date.now()}`,
            appId: 'settings',
            appName: 'Package Installer',
            title: removed.name,
            body: prev.settings.language === 'bn' ? 'অ্যাপ আনইনস্টল করা হয়েছে' : 'App uninstalled',
            timestamp: Date.now(),
            read: false,
          }
        : null;
      return {
        ...prev,
        installedApps: prev.installedApps.filter((a) => a.id !== appId),
        openTasks: prev.openTasks.filter((t) => t.taskKey !== taskKey),
        activeTaskKey: prev.activeTaskKey === taskKey ? null : prev.activeTaskKey,
        files: prev.files.filter((f) => f.id !== `apk-${appId}`),
        notifications: notif && prev.settings.notificationsEnabled ? [notif, ...prev.notifications] : prev.notifications,
        notificationHistory: notif ? [notif, ...prev.notificationHistory].slice(0, 40) : prev.notificationHistory,
      };
    });
  }, []);

  const setWallpaper = useCallback((wallpaper: WallpaperPresetId) => {
    updateSettings({ wallpaper });
  }, [updateSettings]);

  const saveCapturedPhoto = useCallback((dataUrl: string, title = 'IMG_' + new Date().toTimeString().slice(0, 8).replace(/:/g, '')) => {
    const now = Date.now();
    const photo: SimPhoto = {
      id: `ph-${now}`,
      title,
      dataUrl,
      createdAt: now,
      source: 'camera',
    };
    const file: SimFileItem = {
      id: `dcim-${now}`,
      name: `${title}.png`,
      folder: 'DCIM',
      sizeLabel: `${Math.max(24, Math.round(dataUrl.length / 1024))} KB`,
      mimeType: 'image/png',
      dataUrl,
      createdAt: now,
    };
    setState((prev) => ({
      ...prev,
      photos: [photo, ...prev.photos].slice(0, 30),
      files: [file, ...prev.files].slice(0, 50),
    }));
  }, []);

  const deletePhoto = useCallback((photoId: string) => {
    setState((prev) => ({
      ...prev,
      photos: prev.photos.filter((p) => p.id !== photoId),
    }));
  }, []);

  const deleteFile = useCallback((fileId: string) => {
    setState((prev) => ({
      ...prev,
      files: prev.files.filter((f) => f.id !== fileId),
    }));
  }, []);

  const resetAllSimulatorData = useCallback(() => {
    setState((prev) => {
      prev.installedApps.forEach((a) => clearIsolatedAppStorage(a.id));
      return createDefaultSimulatorState(prev.settings.language);
    });
  }, []);

  return {
    state,
    setState,
    updateSettings,
    setLocked,
    setHomePage,
    setWallpaper,
    pushNotification,
    dismissNotification,
    clearNotifications,
    openBuiltinApp,
    openGeneratedApp,
    goHome,
    closeTask,
    clearAllTasks,
    installProjectApp,
    uninstallApp,
    saveCapturedPhoto,
    deletePhoto,
    deleteFile,
    resetAllSimulatorData,
  };
}
