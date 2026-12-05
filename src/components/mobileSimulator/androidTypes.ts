import type { BuilderFile } from '../../types';

export type BuiltinAppId =
  | 'youtube'
  | 'chrome'
  | 'gmail'
  | 'google'
  | 'maps'
  | 'playstore'
  | 'camera'
  | 'gallery'
  | 'calculator'
  | 'calendar'
  | 'clock'
  | 'settings'
  | 'files'
  | 'phone'
  | 'messages'
  | 'contacts';

export interface BuiltinAppMeta {
  id: BuiltinAppId;
  nameBn: string;
  nameEn: string;
  category: 'google' | 'system' | 'media' | 'utility';
  dockDefault?: boolean;
  page: 0 | 1;
}

export type WallpaperPresetId =
  | 'emerald-night'
  | 'obsidian-blue'
  | 'aurora-slate'
  | 'crimson-noir'
  | 'mint-prism'
  | 'pure-oled';

export interface WallpaperPreset {
  id: WallpaperPresetId;
  nameBn: string;
  nameEn: string;
  cssBackground: string;
  accentColor: string;
}

export interface InstalledGeneratedApp {
  id: string;
  name: string;
  packageName: string;
  description: string;
  iconColor: string;
  iconSymbol: string;
  iconSvgDataUrl?: string | null;
  files: BuilderFile[];
  entryHtml: string;
  version: number;
  installedAt: number;
}

export interface OpenAppTask {
  taskKey: string;
  kind: 'builtin' | 'generated';
  id: string;
  title: string;
  subtitle: string;
  lastOpenedAt: number;
}

export interface SimNotification {
  id: string;
  appId: string;
  appName: string;
  title: string;
  body: string;
  timestamp: number;
  read: boolean;
}

export interface SimContact {
  id: string;
  name: string;
  phone: string;
  email: string;
  company?: string;
  avatarColor: string;
}

export interface SimSmsMessage {
  id: string;
  sender: 'me' | 'them';
  text: string;
  timestamp: number;
}

export interface SimSmsThread {
  id: string;
  contactName: string;
  phone: string;
  messages: SimSmsMessage[];
}

export interface SimEmail {
  id: string;
  folder: 'inbox' | 'sent' | 'starred' | 'trash';
  fromName: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  body: string;
  timestamp: number;
  unread: boolean;
}

export interface SimAlarm {
  id: string;
  time24: string;
  label: string;
  enabled: boolean;
  days: string[];
}

export interface SimCalendarEvent {
  id: string;
  dateStr: string; // YYYY-MM-DD
  title: string;
  time: string;
  color: string;
}

export interface SimPhoto {
  id: string;
  title: string;
  dataUrl: string;
  createdAt: number;
  source: 'camera' | 'gallery';
}

export interface SimFileItem {
  id: string;
  name: string;
  folder: 'Downloads' | 'DCIM' | 'Documents' | 'Apps';
  sizeLabel: string;
  mimeType: string;
  previewText?: string;
  dataUrl?: string;
  createdAt: number;
}

export interface SimCallLog {
  id: string;
  name: string;
  phone: string;
  type: 'outgoing' | 'incoming' | 'missed';
  durationSec: number;
  timestamp: number;
}

export interface SimChromeBookmark {
  id: string;
  title: string;
  url: string;
  description: string;
}

export interface SimSettings {
  brightness: number; // 30 - 100
  wallpaper: WallpaperPresetId;
  soundMode: 'sound' | 'vibrate' | 'silent';
  volumeLevel: number; // 0 - 100
  dndEnabled: boolean;
  wifiEnabled: boolean;
  wifiNetwork: string;
  bluetoothEnabled: boolean;
  batterySaver: boolean;
  batteryPercent: number;
  lockScreenEnabled: boolean;
  pinEnabled: boolean;
  pinCode: string;
  language: 'bn' | 'en';
  timeFormat: '12h' | '24h';
  notificationsEnabled: boolean;
  darkTheme: boolean;
}

export interface AndroidSimulatorState {
  locked: boolean;
  homePage: number;
  installedApps: InstalledGeneratedApp[];
  openTasks: OpenAppTask[];
  activeTaskKey: string | null;
  notifications: SimNotification[];
  notificationHistory: SimNotification[];
  contacts: SimContact[];
  smsThreads: SimSmsThread[];
  emails: SimEmail[];
  alarms: SimAlarm[];
  calendarEvents: SimCalendarEvent[];
  photos: SimPhoto[];
  files: SimFileItem[];
  callLogs: SimCallLog[];
  chromeBookmarks: SimChromeBookmark[];
  settings: SimSettings;
}
