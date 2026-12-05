import React, { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  Brain,
  Calendar,
  CheckCircle2,
  Clock,
  Code2,
  Cpu,
  Download,
  Film,
  Gauge,
  Globe,
  Headphones,
  ImagePlus,
  Info,
  Loader2,
  Lock,
  Menu,
  MessageSquare,
  Mic,
  Palette,
  PictureInPicture2,
  Play,
  Save,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  User as UserIcon,
  UserCheck,
  Volume2,
  Zap,
} from 'lucide-react';
import { apiFetch, downloadAuthedFile } from '../lib/api';
import {
  getOverlayCapabilities,
  requestNativeAndroidOverlayPermission,
} from '../lib/androidOverlay';
import { playSoftChime } from '../lib/audio';
import { getHonorificOptionLabels } from '../lib/honorific';
import { formatMediaDeviceError, requestAudioInputStream } from '../lib/mediaDevices';
import {
  CHAT_MODELS,
  type HonorificStyle,
  type PublicUser,
  type SessionItem,
  type UserGender,
  type UserSettings,
  type VoiceName,
} from '../types';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAControls';

interface SettingsViewProps {
  user: PublicUser;
  settings: UserSettings;
  onUpdateSettings: (next: UserSettings) => Promise<void>;
  onConversationsCleared: () => Promise<void>;
  onAccountDeleted: () => void;
  onGoToProfile: () => void;
  onOpenMobileSidebar: () => void;
}

type SettingsTab =
  | 'general'
  | 'appearance'
  | 'chat'
  | 'voice'
  | 'image'
  | 'video'
  | 'privacy'
  | 'notifications';

const TIMEZONES = [
  'Asia/Dhaka',
  'UTC',
  'Asia/Kolkata',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Asia/Singapore',
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  settings,
  onUpdateSettings,
  onConversationsCleared,
  onAccountDeleted,
  onGoToProfile,
  onOpenMobileSidebar,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Audio devices & preview
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [speakers, setSpeakers] = useState<MediaDeviceInfo[]>([]);
  const [previewingVoice, setPreviewingVoice] = useState(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [customInstructionsDraft, setCustomInstructionsDraft] = useState(
    settings.general.customInstructions
  );
  const [micPermissionState, setMicPermissionState] = useState<
    'granted' | 'denied' | 'prompt' | 'unknown'
  >('unknown');
  const [overlayCaps, setOverlayCaps] = useState(() => getOverlayCapabilities());

  // Privacy / Sessions / Deletion
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [deletePassword, setDeletePassword] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const isBn = settings.general.language !== 'en';

  useEffect(() => {
    setCustomInstructionsDraft(settings.general.customInstructions);
  }, [settings.general.customInstructions]);

  const commit = async (next: UserSettings, toast?: string) => {
    const nextIsBn = next.general.language !== 'en';
    const message = toast || (nextIsBn ? 'সেটিংস সেভ হয়েছে' : 'Settings saved');
    setSaving(true);
    setErrorMsg('');
    try {
      await onUpdateSettings(next);
      setSavedToast(message);
      setTimeout(() => setSavedToast(''), 2200);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : nextIsBn
            ? 'সেটিংস সেভ করা যায়নি।'
            : 'Failed to save settings.'
      );
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'voice') {
      setOverlayCaps(getOverlayCapabilities());
      if (navigator.permissions?.query) {
        navigator.permissions
          .query({ name: 'microphone' as PermissionName })
          .then((res) => setMicPermissionState(res.state))
          .catch(() => {});
      }
      if (navigator.mediaDevices?.enumerateDevices) {
        navigator.mediaDevices
          .enumerateDevices()
          .then((devices) => {
            setMics(devices.filter((d) => d.kind === 'audioinput'));
            setSpeakers(devices.filter((d) => d.kind === 'audiooutput'));
          })
          .catch(() => {});
      }
    }
    if (activeTab === 'privacy') {
      apiFetch<{ sessions: SessionItem[] }>('/api/sessions')
        .then((res) => setSessions(res.sessions))
        .catch(() => {});
    }
  }, [activeTab]);

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
    };
  }, []);

  const handlePreviewVoice = async () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    setPreviewingVoice(true);
    setErrorMsg('');
    try {
      const sample =
        settings.voice.speechLanguage === 'en'
          ? 'Hello, I am Mafia AI. Your voice settings are working properly.'
          : 'হ্যালো, আমি মাফিয়া এআই। আপনার ভয়েস সেটিংস এখন সুন্দরভাবে কাজ করছে।';
      const res = await apiFetch<{ audioBase64: string; mimeType: string }>('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify({ text: sample, voiceName: settings.voice.voiceName }),
      });
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      audio.playbackRate = settings.voice.speechSpeed;
      audio.volume = settings.voice.voiceVolume;
      previewAudioRef.current = audio;
      audio.onended = () => {
        if (previewAudioRef.current === audio) previewAudioRef.current = null;
      };
      await audio.play();
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : isBn
              ? 'ভয়েস চালানো যায়নি।'
              : 'Unable to preview voice.'
        );
      }
    } finally {
      setPreviewingVoice(false);
    }
  };

  const handleClearConversations = async (scope: 'trash' | 'all') => {
    setErrorMsg('');
    try {
      await apiFetch(`/api/conversations?scope=${scope}`, { method: 'DELETE' });
      setConfirmClearAll(false);
      await onConversationsCleared();
      setSavedToast(
        scope === 'trash'
          ? isBn
            ? 'ট্র্যাশ খালি করা হয়েছে'
            : 'Trash emptied'
          : isBn
            ? 'সব চ্যাট মুছে ফেলা হয়েছে'
            : 'All conversations deleted'
      );
      setTimeout(() => setSavedToast(''), 2000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBn
            ? 'কথোপকথন মুছে ফেলা যায়নি।'
            : 'Unable to clear conversations.'
      );
    }
  };

  const handleRevokeSession = async (id: string) => {
    setErrorMsg('');
    try {
      await apiFetch(`/api/sessions/${id}`, { method: 'DELETE' });
      setSessions((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBn
            ? 'সেশন বাতিল করা যায়নি।'
            : 'Unable to revoke session.'
      );
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await apiFetch('/api/account', {
        method: 'DELETE',
        body: JSON.stringify({ password: deletePassword }),
      });
      onAccountDeleted();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBn
            ? 'অ্যাকাউন্ট মুছে ফেলা যায়নি।'
            : 'Account deletion failed.'
      );
    }
  };

  const tabs: Array<{
    id: SettingsTab;
    label: string;
    icon: React.ReactNode;
    badgeTone: string;
  }> = [
    {
      id: 'general',
      label: isBn ? 'সাধারণ' : 'General',
      icon: <Globe className="h-4 w-4" />,
      badgeTone: 'bg-[#10A37F]/14 text-[#10A37F]',
    },
    {
      id: 'appearance',
      label: isBn ? 'চেহারা ও থিম' : 'Appearance',
      icon: <Palette className="h-4 w-4" />,
      badgeTone: 'bg-indigo-500/14 text-indigo-500 dark:text-indigo-400',
    },
    {
      id: 'chat',
      label: isBn ? 'চ্যাট' : 'Chat',
      icon: <MessageSquare className="h-4 w-4" />,
      badgeTone: 'bg-sky-500/14 text-sky-600 dark:text-sky-400',
    },
    {
      id: 'voice',
      label: isBn ? 'ভয়েস ও কল' : 'Voice',
      icon: <Volume2 className="h-4 w-4" />,
      badgeTone: 'bg-emerald-500/14 text-emerald-600 dark:text-emerald-400',
    },
    {
      id: 'image',
      label: isBn ? 'ইমেজ স্টুডিও' : 'Image',
      icon: <ImagePlus className="h-4 w-4" />,
      badgeTone: 'bg-amber-500/14 text-amber-600 dark:text-amber-400',
    },
    {
      id: 'video',
      label: isBn ? 'ভিডিও স্টুডিও' : 'Video',
      icon: <Film className="h-4 w-4" />,
      badgeTone: 'bg-rose-500/14 text-rose-600 dark:text-rose-400',
    },
    {
      id: 'privacy',
      label: isBn ? 'নিরাপত্তা ও তথ্য' : 'Privacy',
      icon: <ShieldCheck className="h-4 w-4" />,
      badgeTone: 'bg-teal-500/14 text-teal-600 dark:text-teal-400',
    },
    {
      id: 'notifications',
      label: isBn ? 'নোটিফিকেশন' : 'Notifications',
      icon: <BellRing className="h-4 w-4" />,
      badgeTone: 'bg-violet-500/14 text-violet-600 dark:text-violet-400',
    },
  ];

  const selectCls =
    'min-h-[40px] rounded-xl border border-black/10 bg-[#F7F7F8] px-3 py-2 text-xs font-medium text-[#0D0D0D] outline-none transition focus:border-[#10A37F] dark:border-white/12 dark:bg-[#262626] dark:text-[#ECECEC]';

  const SettingRow: React.FC<{
    icon: React.ReactNode;
    badgeTone?: string;
    title: string;
    description: string;
    control: React.ReactNode;
  }> = ({
    icon,
    badgeTone = 'bg-black/6 text-neutral-700 dark:bg-white/10 dark:text-neutral-200',
    title,
    description,
    control,
  }) => (
    <div className="flex min-h-[60px] flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center">
      <div className="flex min-w-0 items-start gap-3 sm:items-center">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${badgeTone}`}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <div className="text-sm font-medium leading-snug text-[#0D0D0D] dark:text-white">
            {title}
          </div>
          <div className="mt-0.5 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
            {description}
          </div>
        </div>
      </div>
      <div className="shrink-0 pl-12 sm:pl-0">{control}</div>
    </div>
  );

  const ToggleRow: React.FC<{
    icon?: React.ReactNode;
    badgeTone?: string;
    title: string;
    description: string;
    checked: boolean;
    onChange: (v: boolean) => void;
  }> = ({
    icon,
    badgeTone = 'bg-[#10A37F]/12 text-[#10A37F]',
    title,
    description,
    checked,
    onChange,
  }) => (
    <div className="flex min-h-[60px] items-center justify-between gap-4 px-4 py-3.5">
      <div className="flex min-w-0 items-center gap-3">
        {icon && (
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${badgeTone}`}
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <div className="text-sm font-medium leading-snug text-[#0D0D0D] dark:text-white">
            {title}
          </div>
          <div className="mt-0.5 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
            {description}
          </div>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-[#10A37F]' : 'bg-black/20 dark:bg-white/20'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );

  const groupCardCls =
    'overflow-hidden rounded-2xl border border-black/8 bg-white shadow-2xs divide-y divide-black/6 dark:border-white/10 dark:bg-[#1E1E1E] dark:divide-white/8';

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-[#F4F5F7] text-[#0D0D0D] dark:bg-[#121212] dark:text-[#ECECEC]">
      {/* Native App Sticky Blurred Header */}
      <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center justify-between border-b border-black/8 bg-white/90 px-3.5 backdrop-blur-md sm:px-5 dark:border-white/8 dark:bg-[#161616]/90">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="flex h-11 w-11 items-center justify-center rounded-2xl hover:bg-black/5 active:scale-95 md:hidden dark:hover:bg-white/8"
            aria-label={isBn ? 'মেনু খুলুন' : 'Open menu'}
          >
            <Menu className="h-5 w-5" />
          </button>
          <BrandLogo size={28} />
          <div>
            <h1 className="font-display text-[15px] font-semibold leading-tight">
              {isBn ? 'সেটিংস · Mafia AI' : 'Settings · Mafia AI'}
            </h1>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              {isBn ? 'মাফিয়া এআই · পছন্দ ও কন্ট্রোল' : 'Mafia AI · Preferences & controls'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {saving && <Loader2 className="h-4 w-4 animate-spin text-[#10A37F]" />}
          {savedToast && (
            <span className="inline-flex items-center gap-1 rounded-xl bg-[#10A37F]/12 px-2.5 py-1 font-medium text-[#10A37F]">
              <CheckCircle2 className="h-3.5 w-3.5" /> {savedToast}
            </span>
          )}
          <PWAInstallButton isBn={isBn} compact />
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-3.5 py-4 sm:p-6">
        <div className="mx-auto flex max-w-4xl flex-col gap-5 md:flex-row">
          {/* App-Style Tab Navigation */}
          <nav className="no-scrollbar flex shrink-0 gap-1.5 overflow-x-auto pb-1 md:w-56 md:flex-col md:overflow-visible md:pb-0">
            {tabs.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-2xl px-3 py-2 text-xs font-medium transition active:scale-[0.98] ${
                    active
                      ? 'bg-white text-[#0D0D0D] shadow-xs ring-1 ring-black/8 dark:bg-[#222222] dark:text-white dark:ring-white/12'
                      : 'text-neutral-600 hover:bg-black/5 dark:text-neutral-400 dark:hover:bg-white/6'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
                      active ? t.badgeTone : 'bg-black/5 text-neutral-500 dark:bg-white/8 dark:text-neutral-400'
                    }`}
                  >
                    {t.icon}
                  </span>
                  <span className="whitespace-nowrap">{t.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Settings Content */}
          <div className="min-w-0 flex-1 space-y-4">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs font-medium text-red-700 dark:text-red-300"
              >
                {errorMsg}
              </div>
            )}

            {activeTab === 'general' && (
              <div className="space-y-4">
                <div className={groupCardCls}>
                  <SettingRow
                    icon={<Globe className="h-4 w-4" />}
                    badgeTone="bg-[#10A37F]/14 text-[#10A37F]"
                    title={isBn ? 'ভাষা' : 'Language'}
                    description={
                      isBn
                        ? 'ইন্টারফেস ও এআই উত্তরের ভাষা নির্বাচন করুন'
                        : 'Interface & default AI response language'
                    }
                    control={
                      <select
                        value={settings.general.language}
                        onChange={(e) =>
                          void commit({
                            ...settings,
                            general: {
                              ...settings.general,
                              language: e.target.value as UserSettings['general']['language'],
                            },
                          })
                        }
                        className={selectCls}
                      >
                        <option value="bn">বাংলা (Bengali)</option>
                        <option value="auto">
                          {isBn ? 'স্বয়ংক্রিয় (বাংলা / English)' : 'Auto-detect (বাংলা / English)'}
                        </option>
                        <option value="en">English</option>
                      </select>
                    }
                  />

                  <SettingRow
                    icon={<UserIcon className="h-4 w-4" />}
                    badgeTone="bg-rose-500/14 text-rose-600 dark:text-rose-400"
                    title={isBn ? 'ব্যবহারকারীর পরিচয় (ছেলে / মেয়ে)' : 'User Identity (Gender)'}
                    description={
                      isBn
                        ? 'ছেলে হলে ভাইয়া/স্যার এবং মেয়ে হলে আপু/ম্যাম অনুযায়ী সম্মান দিয়ে ডাকবে'
                        : 'Select Male, Female, or Auto so Mafia AI addresses you respectfully'
                    }
                    control={
                      <select
                        value={settings.general.userGender || 'auto'}
                        onChange={(e) =>
                          void commit({
                            ...settings,
                            general: {
                              ...settings.general,
                              userGender: e.target.value as UserGender,
                            },
                          })
                        }
                        className={selectCls}
                      >
                        <option value="auto">
                          {isBn ? 'স্বয়ংক্রিয় (নাম ও কথা অনুযায়ী)' : 'Auto (By name & voice)'}
                        </option>
                        <option value="male">{isBn ? 'ছেলে (Male)' : 'Male'}</option>
                        <option value="female">{isBn ? 'মেয়ে (Female)' : 'Female'}</option>
                      </select>
                    }
                  />

                  {(() => {
                    const labels = getHonorificOptionLabels(settings.general.userGender, isBn);
                    const currentStyle = settings.general.honorificStyle || 'friendly';
                    return (
                      <SettingRow
                        icon={<UserCheck className="h-4 w-4" />}
                        badgeTone="bg-emerald-500/14 text-emerald-600 dark:text-emerald-400"
                        title={isBn ? 'সম্মানসূচক ডাক (সম্বোধন)' : 'Respectful Address Title'}
                        description={
                          isBn
                            ? 'ছেলে হলে ভাইয়া বা স্যার এবং মেয়ে হলে আপু বা ম্যাম বেছে নিন'
                            : 'Choose between Bhaiya / Sir or Apu / Ma’am'
                        }
                        control={
                          <div className="flex rounded-xl bg-black/6 p-1 text-xs font-medium dark:bg-white/8">
                            <button
                              type="button"
                              onClick={() =>
                                void commit({
                                  ...settings,
                                  general: {
                                    ...settings.general,
                                    honorificStyle: 'friendly' as HonorificStyle,
                                  },
                                })
                              }
                              className={`rounded-lg px-3 py-1.5 whitespace-nowrap transition ${
                                currentStyle === 'friendly'
                                  ? 'bg-[#10A37F] font-semibold text-white shadow-xs'
                                  : 'text-neutral-600 dark:text-neutral-300'
                              }`}
                            >
                              {labels.friendlyLabel}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void commit({
                                  ...settings,
                                  general: {
                                    ...settings.general,
                                    honorificStyle: 'formal' as HonorificStyle,
                                  },
                                })
                              }
                              className={`rounded-lg px-3 py-1.5 whitespace-nowrap transition ${
                                currentStyle === 'formal'
                                  ? 'bg-[#10A37F] font-semibold text-white shadow-xs'
                                  : 'text-neutral-600 dark:text-neutral-300'
                              }`}
                            >
                              {labels.formalLabel}
                            </button>
                          </div>
                        }
                      />
                    );
                  })()}

                  <SettingRow
                    icon={<Cpu className="h-4 w-4" />}
                    badgeTone="bg-sky-500/14 text-sky-600 dark:text-sky-400"
                    title={isBn ? 'ডিফল্ট AI মোড' : 'Default AI Model'}
                    description={
                      isBn
                        ? 'নতুন চ্যাট শুরু করলে এই মোড চালু হবে'
                        : 'Used when starting a new conversation'
                    }
                    control={
                      <select
                        value={settings.general.defaultModel}
                        onChange={(e) =>
                          void commit({
                            ...settings,
                            general: { ...settings.general, defaultModel: e.target.value },
                          })
                        }
                        className={selectCls}
                      >
                        {CHAT_MODELS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    }
                  />

                  <SettingRow
                    icon={<Clock className="h-4 w-4" />}
                    badgeTone="bg-indigo-500/14 text-indigo-600 dark:text-indigo-400"
                    title={isBn ? 'সময় অঞ্চল' : 'Time Zone'}
                    description={
                      isBn
                        ? 'মেসেজ ও ইতিহাসের সময় দেখাতে ব্যবহৃত হয়'
                        : 'Applies to message & history timestamps'
                    }
                    control={
                      <select
                        value={settings.general.timeZone}
                        onChange={(e) =>
                          void commit({
                            ...settings,
                            general: { ...settings.general, timeZone: e.target.value },
                          })
                        }
                        className={selectCls}
                      >
                        {TIMEZONES.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz === 'Asia/Dhaka' ? 'Asia/Dhaka (বাংলাদেশ)' : tz}
                          </option>
                        ))}
                      </select>
                    }
                  />

                  <SettingRow
                    icon={<Calendar className="h-4 w-4" />}
                    badgeTone="bg-amber-500/14 text-amber-600 dark:text-amber-400"
                    title={isBn ? 'তারিখের ধরন' : 'Date Format'}
                    description={
                      isBn
                        ? 'চ্যাটে সময় দেখানোর ফরম্যাট'
                        : 'Controls how timestamps display across chat'
                    }
                    control={
                      <select
                        value={settings.general.dateFormat}
                        onChange={(e) =>
                          void commit({
                            ...settings,
                            general: {
                              ...settings.general,
                              dateFormat: e.target.value as UserSettings['general']['dateFormat'],
                            },
                          })
                        }
                        className={selectCls}
                      >
                        <option value="relative">
                          {isBn ? 'আপেক্ষিক (এইমাত্র, ৫ মিনিট আগে)' : 'Relative (Just now, 5m ago)'}
                        </option>
                        <option value="YYYY-MM-DD">YYYY-MM-DD HH:mm</option>
                        <option value="DD/MM/YYYY">DD/MM/YYYY HH:mm</option>
                        <option value="MM/DD/YYYY">MM/DD/YYYY HH:mm</option>
                      </select>
                    }
                  />

                  <SettingRow
                    icon={<Sliders className="h-4 w-4" />}
                    badgeTone="bg-violet-500/14 text-violet-600 dark:text-violet-400"
                    title={isBn ? 'উত্তরের ধরন' : 'Response Preferences'}
                    description={
                      isBn
                        ? 'Mafia AI-এর কথাবার্তার গভীরতা ও টোন ঠিক করুন'
                        : 'Steers tone and depth of Mafia AI answers'
                    }
                    control={
                      <select
                        value={settings.general.responsePreference}
                        onChange={(e) =>
                          void commit({
                            ...settings,
                            general: {
                              ...settings.general,
                              responsePreference: e.target
                                .value as UserSettings['general']['responsePreference'],
                            },
                          })
                        }
                        className={selectCls}
                      >
                        <option value="balanced">
                          {isBn ? 'স্বাভাবিক ও ভারসাম্যপূর্ণ' : 'Balanced'}
                        </option>
                        <option value="concise">{isBn ? 'সংক্ষিপ্ত ও সরাসরি' : 'Concise'}</option>
                        <option value="detailed">
                          {isBn ? 'বিস্তারিত ও উদাহরণসহ' : 'Detailed'}
                        </option>
                        <option value="technical">
                          {isBn ? 'টেকনিক্যাল ও প্রফেশনাল' : 'Technical'}
                        </option>
                      </select>
                    }
                  />
                </div>

                {/* Custom Instructions Card */}
                <div className="rounded-2xl border border-black/8 bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#1E1E1E]">
                  <div className="mb-2.5 flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#10A37F]/14 text-[#10A37F]">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <label className="text-sm font-medium">
                      {isBn ? 'বিশেষ নির্দেশনা (Custom Instructions)' : 'Custom Instructions'}
                    </label>
                  </div>
                  <textarea
                    rows={3}
                    value={customInstructionsDraft}
                    onChange={(e) => setCustomInstructionsDraft(e.target.value)}
                    onBlur={() => {
                      if (customInstructionsDraft !== settings.general.customInstructions) {
                        void commit({
                          ...settings,
                          general: {
                            ...settings.general,
                            customInstructions: customInstructionsDraft,
                          },
                        });
                      }
                    }}
                    placeholder={
                      isBn
                        ? 'Mafia AI কীভাবে উত্তর দেবে বা আপনার কাজের ধরন সম্পর্কে কী মনে রাখবে লিখুন...'
                        : 'What should Mafia AI know about your workflow or preferences?'
                    }
                    className="w-full rounded-2xl border border-black/10 bg-[#F7F7F8] p-3 text-xs outline-none transition focus:border-[#10A37F] dark:border-white/12 dark:bg-[#262626]"
                  />
                </div>

                {/* Official Software Logo, Version & Regional Optimization Card */}
                <div className="flex flex-col gap-3 rounded-2xl border border-black/8 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-[#1E1E1E]">
                  <div className="flex items-center gap-3.5">
                    <div className="rounded-full p-0.5 ring-2 ring-[#10A37F]/35">
                      <BrandLogo size={46} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-sm font-semibold text-[#0D0D0D] dark:text-white">
                          Mafia AI
                        </span>
                        <span className="text-[11px] font-semibold text-[#10A37F]">v2.4.0</span>
                      </div>
                      <div className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                        {isBn
                          ? 'মাফিয়া এআই · বাংলাদেশ ও আন্তর্জাতিক ব্যবহারকারীদের জন্য নির্মিত'
                          : 'Mafia AI · Optimized for Bangladeshi & global users'}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-neutral-400">
                        <Info className="h-3 w-3 shrink-0" />
                        <span>
                          {isBn ? 'নির্মাতা: এমআর মাফিয়া ভাই' : 'Created by MR Mafia Vai'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-300">
                    <Smartphone className="h-4 w-4 text-[#10A37F]" />
                    <span>{isBn ? 'ডেস্কটপ ও মোবাইল প্রস্তুত' : 'Web, iOS & Android PWA'}</span>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'appearance' && (
              <div className={groupCardCls}>
                <SettingRow
                  icon={<Palette className="h-4 w-4" />}
                  badgeTone="bg-indigo-500/14 text-indigo-600 dark:text-indigo-400"
                  title={isBn ? 'থিম মোড' : 'Theme'}
                  description={
                    isBn
                      ? 'ডার্ক, লাইট বা ডিভাইস সিস্টেম থিম বেছে নিন'
                      : 'Switch between Light, Dark, or System preference'
                  }
                  control={
                    <div className="flex rounded-xl bg-black/6 p-1 text-xs font-medium dark:bg-white/8">
                      {(['dark', 'light', 'system'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() =>
                            void commit({
                              ...settings,
                              appearance: { ...settings.appearance, theme: t },
                            })
                          }
                          className={`min-h-[34px] rounded-lg px-3 py-1 transition ${
                            settings.appearance.theme === t
                              ? 'bg-white text-[#0D0D0D] shadow-xs dark:bg-[#2F2F2F] dark:text-white'
                              : 'text-neutral-500'
                          }`}
                        >
                          {isBn
                            ? t === 'dark'
                              ? 'কালো (Dark)'
                              : t === 'light'
                                ? 'সাদা (Light)'
                                : 'সিস্টেম'
                            : t.charAt(0).toUpperCase() + t.slice(1)}
                        </button>
                      ))}
                    </div>
                  }
                />

                <SettingRow
                  icon={<Sliders className="h-4 w-4" />}
                  badgeTone="bg-sky-500/14 text-sky-600 dark:text-sky-400"
                  title={isBn ? 'লেখার আকার' : 'Font Size'}
                  description={
                    isBn
                      ? 'পুরো অ্যাপের টেক্সট সাইজ পরিবর্তন করুন'
                      : 'Adjust global interface text scale'
                  }
                  control={
                    <select
                      value={settings.appearance.fontSize}
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          appearance: {
                            ...settings.appearance,
                            fontSize: e.target.value as UserSettings['appearance']['fontSize'],
                          },
                        })
                      }
                      className={selectCls}
                    >
                      <option value="small">{isBn ? 'ছোট' : 'Small'}</option>
                      <option value="medium">{isBn ? 'মাঝারি (ডিফল্ট)' : 'Medium (Default)'}</option>
                      <option value="large">{isBn ? 'বড়' : 'Large'}</option>
                    </select>
                  }
                />

                <SettingRow
                  icon={<Smartphone className="h-4 w-4" />}
                  badgeTone="bg-[#10A37F]/14 text-[#10A37F]"
                  title={isBn ? 'মোবাইল হোম স্ক্রিন অ্যাপ' : 'Mobile Home Screen App'}
                  description={
                    isBn
                      ? 'হাই-এআই Mafia AI লোগোসহ ফোনের স্ক্রিনে সরাসরি চালান'
                      : 'Launch Mafia AI with its circular emblem from your home screen'
                  }
                  control={<PWAInstallButton isBn={isBn} />}
                />

                <ToggleRow
                  icon={<Sliders className="h-4 w-4" />}
                  badgeTone="bg-neutral-500/14 text-neutral-600 dark:text-neutral-300"
                  title={isBn ? 'কমপ্যাক্ট সাইডবার' : 'Compact Sidebar'}
                  description={
                    isBn
                      ? 'চ্যাট হিস্ট্রি তালিকা আরও ঘন ও গুছানো দেখান'
                      : 'Tighter spacing for conversation history items'
                  }
                  checked={settings.appearance.compactSidebar}
                  onChange={(v) =>
                    void commit({
                      ...settings,
                      appearance: { ...settings.appearance, compactSidebar: v },
                    })
                  }
                />
                <ToggleRow
                  icon={<Sparkles className="h-4 w-4" />}
                  badgeTone="bg-[#10A37F]/14 text-[#10A37F]"
                  title={isBn ? 'এআই লোগো দেখান' : 'Show Assistant Avatars'}
                  description={
                    isBn
                      ? 'প্রতিটি উত্তরের পাশে গোল Mafia AI লোগো দেখান'
                      : 'Display Mafia AI emblem beside assistant replies'
                  }
                  checked={settings.appearance.showAvatars}
                  onChange={(v) =>
                    void commit({
                      ...settings,
                      appearance: { ...settings.appearance, showAvatars: v },
                    })
                  }
                />
                <ToggleRow
                  icon={<Clock className="h-4 w-4" />}
                  badgeTone="bg-amber-500/14 text-amber-600 dark:text-amber-400"
                  title={isBn ? 'সময় দেখান' : 'Show Timestamps'}
                  description={
                    isBn
                      ? 'প্রতিটি মেসেজের নিচে সময় দেখান'
                      : 'Display formatted time under messages'
                  }
                  checked={settings.appearance.showTimestamps}
                  onChange={(v) =>
                    void commit({
                      ...settings,
                      appearance: { ...settings.appearance, showTimestamps: v },
                    })
                  }
                />
              </div>
            )}

            {activeTab === 'chat' && (
              <div className={groupCardCls}>
                <ToggleRow
                  icon={<Zap className="h-4 w-4" />}
                  badgeTone="bg-amber-500/14 text-amber-600 dark:text-amber-400"
                  title={isBn ? 'Enter চাপলেই মেসেজ পাঠান' : 'Enter to Send'}
                  description={
                    isBn
                      ? 'বন্ধ থাকলে Ctrl/Cmd+Enter চাপলে মেসেজ যাবে'
                      : 'Press Enter to send messages (when off, use Ctrl/Cmd+Enter)'
                  }
                  checked={settings.chat.enterToSend}
                  onChange={(v) =>
                    void commit({ ...settings, chat: { ...settings.chat, enterToSend: v } })
                  }
                />
                <ToggleRow
                  icon={<MessageSquare className="h-4 w-4" />}
                  badgeTone="bg-sky-500/14 text-sky-600 dark:text-sky-400"
                  title={isBn ? 'চ্যাট হিস্ট্রি সেভ রাখুন' : 'Save Conversation History'}
                  description={
                    isBn
                      ? 'আপনার সব কথোপকথন অ্যাকাউন্টে নিরাপদে সংরক্ষণ করুন'
                      : 'Persist new messages in your Mafia AI database history'
                  }
                  checked={settings.chat.saveHistory}
                  onChange={(v) =>
                    void commit({ ...settings, chat: { ...settings.chat, saveHistory: v } })
                  }
                />
                <ToggleRow
                  icon={<Brain className="h-4 w-4" />}
                  badgeTone="bg-violet-500/14 text-violet-600 dark:text-violet-400"
                  title={isBn ? 'স্মার্ট মেমোরি' : 'Memory Preferences'}
                  description={
                    isBn
                      ? 'আগের আলোচনার প্রসঙ্গ নতুন চ্যাটে কাজে লাগান'
                      : 'Include recent workspace topics as context across conversations'
                  }
                  checked={settings.chat.memoryEnabled}
                  onChange={(v) =>
                    void commit({ ...settings, chat: { ...settings.chat, memoryEnabled: v } })
                  }
                />
                <ToggleRow
                  icon={<Sparkles className="h-4 w-4" />}
                  badgeTone="bg-[#10A37F]/14 text-[#10A37F]"
                  title={isBn ? 'লাইভ স্ট্রিমিং উত্তর' : 'Streaming Responses'}
                  description={
                    isBn
                      ? 'লেখার সাথে সাথে রিয়েল-টাইমে উত্তর দেখান'
                      : 'Stream tokens progressively as Mafia AI writes'
                  }
                  checked={settings.chat.streamingEnabled}
                  onChange={(v) =>
                    void commit({ ...settings, chat: { ...settings.chat, streamingEnabled: v } })
                  }
                />
                <ToggleRow
                  icon={<Code2 className="h-4 w-4" />}
                  badgeTone="bg-indigo-500/14 text-indigo-600 dark:text-indigo-400"
                  title={isBn ? 'কোডের লাইন নম্বর দেখান' : 'Show Code Line Numbers'}
                  description={
                    isBn
                      ? 'কোড ব্লকের বামে লাইন নম্বর প্রদর্শন করুন'
                      : 'Display line numbers inside fenced code blocks'
                  }
                  checked={settings.chat.showCodeLineNumbers}
                  onChange={(v) =>
                    void commit({ ...settings, chat: { ...settings.chat, showCodeLineNumbers: v } })
                  }
                />
                <SettingRow
                  icon={<Sliders className="h-4 w-4" />}
                  badgeTone="bg-neutral-500/14 text-neutral-600 dark:text-neutral-300"
                  title={isBn ? 'মেসেজের ফাঁকা জায়গা' : 'Message Display Density'}
                  description={
                    isBn
                      ? 'মেসেজগুলোর মাঝখানের দূরত্ব নির্ধারণ করুন'
                      : 'Controls vertical spacing between messages'
                  }
                  control={
                    <select
                      value={settings.chat.messageDensity}
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          chat: {
                            ...settings.chat,
                            messageDensity: e.target.value as UserSettings['chat']['messageDensity'],
                          },
                        })
                      }
                      className={selectCls}
                    >
                      <option value="comfortable">{isBn ? 'আরামদায়ক' : 'Comfortable'}</option>
                      <option value="compact">{isBn ? 'সংক্ষিপ্ত' : 'Compact'}</option>
                    </select>
                  }
                />
              </div>
            )}

            {activeTab === 'voice' && (
              <div className="space-y-4">
                <div className={groupCardCls}>
                  <SettingRow
                    icon={<Volume2 className="h-4 w-4" />}
                    badgeTone="bg-[#10A37F]/14 text-[#10A37F]"
                    title={isBn ? 'ভয়েস কণ্ঠ নির্বাচন' : 'Voice Selection'}
                    description={
                      isBn
                        ? 'লাইভ ভয়েস কল ও উত্তর শুনে পড়ার জন্য কণ্ঠ বেছে নিন'
                        : 'Used in Live Voice calls & message Read Aloud'
                    }
                    control={
                      <div className="flex items-center gap-2">
                        <select
                          value={settings.voice.voiceName}
                          onChange={(e) =>
                            void commit({
                              ...settings,
                              voice: { ...settings.voice, voiceName: e.target.value as VoiceName },
                            })
                          }
                          className={selectCls}
                        >
                          {(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir'] as const).map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => void handlePreviewVoice()}
                          disabled={previewingVoice}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/10 bg-[#F7F7F8] px-3.5 py-2 text-xs font-medium transition hover:bg-black/5 active:scale-95 dark:border-white/12 dark:bg-[#262626]"
                        >
                          {previewingVoice ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#10A37F]" />
                          ) : (
                            <Play className="h-3.5 w-3.5 text-[#10A37F]" />
                          )}
                          <span>{isBn ? 'শুনুন' : 'Test'}</span>
                        </button>
                      </div>
                    }
                  />

                  <div className="px-4 py-3.5">
                    <div className="flex items-center justify-between text-sm font-medium">
                      <span className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/14 text-sky-600 dark:text-sky-400">
                          <Gauge className="h-4 w-4" />
                        </span>
                        <span>{isBn ? 'কথা বলার গতি' : 'Voice Speed'}</span>
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#10A37F]">
                        {settings.voice.speechSpeed.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.75}
                      max={1.5}
                      step={0.05}
                      value={settings.voice.speechSpeed}
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          voice: { ...settings.voice, speechSpeed: Number(e.target.value) },
                        })
                      }
                      className="mt-2.5 w-full accent-[#10A37F]"
                    />
                  </div>

                  <div className="px-4 py-3.5">
                    <div className="flex items-center justify-between text-sm font-medium">
                      <span className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/14 text-emerald-600 dark:text-emerald-400">
                          <Volume2 className="h-4 w-4" />
                        </span>
                        <span>{isBn ? 'ভয়েসের ভলিউম' : 'Voice Volume'}</span>
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#10A37F]">
                        {Math.round(settings.voice.voiceVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.0}
                      step={0.05}
                      value={settings.voice.voiceVolume}
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          voice: { ...settings.voice, voiceVolume: Number(e.target.value) },
                        })
                      }
                      className="mt-2.5 w-full accent-[#10A37F]"
                    />
                  </div>

                  <SettingRow
                    icon={<Mic className="h-4 w-4" />}
                    badgeTone="bg-indigo-500/14 text-indigo-600 dark:text-indigo-400"
                    title={isBn ? 'মাইক্রোফোন ইনপুট' : 'Microphone Input'}
                    description={
                      isBn ? 'কথা বলার মাইক্রোফোন নির্বাচন করুন' : 'Select preferred audio input device'
                    }
                    control={
                      <select
                        value={settings.voice.microphoneId}
                        onChange={(e) =>
                          void commit({
                            ...settings,
                            voice: { ...settings.voice, microphoneId: e.target.value },
                          })
                        }
                        className={`${selectCls} max-w-[230px]`}
                      >
                        <option value="default">
                          {isBn ? 'সিস্টেম ডিফল্ট মাইক্রোফোন' : 'System Default Microphone'}
                        </option>
                        {mics.map((m, idx) => (
                          <option key={m.deviceId || idx} value={m.deviceId}>
                            {m.label || (isBn ? `মাইক্রোফোন ${idx + 1}` : `Microphone ${idx + 1}`)}
                          </option>
                        ))}
                      </select>
                    }
                  />

                  <SettingRow
                    icon={<Headphones className="h-4 w-4" />}
                    badgeTone="bg-amber-500/14 text-amber-600 dark:text-amber-400"
                    title={isBn ? 'অডিও আউটপুট' : 'Audio Output'}
                    description={
                      isBn ? 'স্পিকার বা হেডফোন নির্বাচন করুন' : 'Speaker / headphone device'
                    }
                    control={
                      <select
                        value={settings.voice.audioOutputId}
                        onChange={(e) =>
                          void commit({
                            ...settings,
                            voice: { ...settings.voice, audioOutputId: e.target.value },
                          })
                        }
                        className={`${selectCls} max-w-[230px]`}
                      >
                        <option value="default">
                          {isBn ? 'সিস্টেম ডিফল্ট স্পিকার' : 'System Default Output'}
                        </option>
                        {speakers.map((s, idx) => (
                          <option key={s.deviceId || idx} value={s.deviceId}>
                            {s.label || (isBn ? `স্পিকার ${idx + 1}` : `Speaker ${idx + 1}`)}
                          </option>
                        ))}
                      </select>
                    }
                  />

                  <SettingRow
                    icon={<Globe className="h-4 w-4" />}
                    badgeTone="bg-teal-500/14 text-teal-600 dark:text-teal-400"
                    title={isBn ? 'কথা বলার ভাষা' : 'Speech Language'}
                    description={
                      isBn
                        ? 'স্পষ্ট বাংলাদেশি বাংলা ও ইংরেজি ভয়েস সাপোর্ট'
                        : 'Bilingual Bengali / English voice recognition'
                    }
                    control={
                      <select
                        value={settings.voice.speechLanguage}
                        onChange={(e) =>
                          void commit({
                            ...settings,
                            voice: {
                              ...settings.voice,
                              speechLanguage: e.target
                                .value as UserSettings['voice']['speechLanguage'],
                            },
                          })
                        }
                        className={selectCls}
                      >
                        <option value="bn">বাংলা (স্পষ্ট বাংলাদেশি উচ্চারণ)</option>
                        <option value="auto">
                          {isBn ? 'স্বয়ংক্রিয় (বাংলা ও ইংরেজি)' : 'Auto (Bengali & English)'}
                        </option>
                        <option value="en">English</option>
                      </select>
                    }
                  />

                  <ToggleRow
                    icon={<MessageSquare className="h-4 w-4" />}
                    badgeTone="bg-sky-500/14 text-sky-600 dark:text-sky-400"
                    title={isBn ? 'লাইভ সাবটাইটেল / ট্রান্সক্রিপ্ট' : 'Live Transcript'}
                    description={
                      isBn
                        ? 'ভয়েস কল চলাকালীন কথাবার্তা স্ক্রিনে লেখা হিসেবে দেখান'
                        : 'Display real-time speech transcript during Live Voice calls'
                    }
                    checked={settings.voice.liveTranscript}
                    onChange={(v) =>
                      void commit({
                        ...settings,
                        voice: { ...settings.voice, liveTranscript: v },
                      })
                    }
                  />
                  <ToggleRow
                    icon={<Zap className="h-4 w-4" />}
                    badgeTone="bg-rose-500/14 text-rose-600 dark:text-rose-400"
                    title={isBn ? 'কথার মাঝে থামানো (Barge-In)' : 'Interruption Controls (Barge-In)'}
                    description={
                      isBn
                        ? 'এআই বলার সময় আপনি কথা শুরু করলে সাথে সাথে তা থেমে যাবে'
                        : 'Allow speaking mid-sentence to interrupt Mafia AI immediately'
                    }
                    checked={settings.voice.interruptionEnabled}
                    onChange={(v) =>
                      void commit({
                        ...settings,
                        voice: { ...settings.voice, interruptionEnabled: v },
                      })
                    }
                  />
                </div>

                {/* Cross-App Floating Overlay & Background Voice Permissions */}
                <div className="rounded-2xl border border-black/8 bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#1E1E1E]">
                  <div className="flex items-center gap-2.5 text-sm font-semibold">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#10A37F]/14 text-[#10A37F]">
                      <PictureInPicture2 className="h-4 w-4" />
                    </span>
                    <span>
                      {isBn
                        ? 'ভাসমান অর্ব ও ব্যাকগ্রাউন্ড লাইভ কল'
                        : 'Cross-App Floating Overlay & Background Call'}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                    {isBn
                      ? 'কল চলাকালীন "ছোট করুন" চাপলে মোবাইল ও ডেস্কটপে অন্য অ্যাপের (Facebook, Messenger, Telegram) ওপরেও সূর্যরশ্মি গোল Mafia AI আইকন ভাসবে এবং ব্যাকগ্রাউন্ডে কথা চালু থাকবে।'
                      : 'Minimizing an active call floats the radiant circular Mafia AI orb across apps via Picture-in-Picture or Android Overlay while keeping background voice active.'}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg('');
                        try {
                          const stream = await requestAudioInputStream(settings.voice.microphoneId);
                          stream.getTracks().forEach((t) => t.stop());
                          setMicPermissionState('granted');
                          const devices = await navigator.mediaDevices.enumerateDevices();
                          setMics(devices.filter((d) => d.kind === 'audioinput'));
                          setSpeakers(devices.filter((d) => d.kind === 'audiooutput'));
                          setSavedToast(isBn ? 'মাইক্রোফোন অনুমতি চালু হয়েছে' : 'Microphone enabled');
                          setTimeout(() => setSavedToast(''), 2000);
                        } catch (err) {
                          const name = err instanceof Error ? err.name : '';
                          if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
                            setMicPermissionState('denied');
                          }
                          setErrorMsg(formatMediaDeviceError(err, 'mic', isBn));
                        }
                      }}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-black/10 bg-[#F7F7F8] px-3.5 py-2 text-xs font-medium transition hover:bg-black/5 active:scale-95 dark:border-white/12 dark:bg-[#262626]"
                    >
                      <Mic className="h-4 w-4 text-[#10A37F]" />
                      <span>
                        {micPermissionState === 'granted'
                          ? isBn
                            ? 'মাইক্রোফোন চালু আছে'
                            : 'Mic Permitted'
                          : isBn
                            ? 'মাইক্রোফোন অনুমতি দিন'
                            : 'Allow Microphone'}
                      </span>
                    </button>

                    {overlayCaps.supportsNotifications && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (typeof Notification === 'undefined') return;
                          const perm = await Notification.requestPermission();
                          setOverlayCaps(getOverlayCapabilities());
                          if (perm === 'granted') {
                            await commit(
                              {
                                ...settings,
                                notifications: { ...settings.notifications, desktopAlerts: true },
                              },
                              isBn ? 'ব্যাকগ্রাউন্ড কল নোটিফিকেশন চালু' : 'Background alerts enabled'
                            );
                          }
                        }}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-black/10 bg-[#F7F7F8] px-3.5 py-2 text-xs font-medium transition hover:bg-black/5 active:scale-95 dark:border-white/12 dark:bg-[#262626]"
                      >
                        <BellRing className="h-4 w-4 text-[#10A37F]" />
                        <span>
                          {overlayCaps.notificationPermission === 'granted'
                            ? isBn
                              ? 'ব্যাকগ্রাউন্ড কল এলার্ট চালু'
                              : 'Call Alerts Enabled'
                            : isBn
                              ? 'ব্যাকগ্রাউন্ড এলার্ট চালু করুন'
                              : 'Enable Background Alert'}
                        </span>
                      </button>
                    )}

                    {overlayCaps.hasNativeAndroidBridge && !overlayCaps.nativeOverlayPermitted && (
                      <button
                        type="button"
                        onClick={() => {
                          requestNativeAndroidOverlayPermission();
                          setTimeout(() => setOverlayCaps(getOverlayCapabilities()), 800);
                        }}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#10A37F] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#0E9272] active:scale-95"
                      >
                        <Smartphone className="h-4 w-4" />
                        <span>{isBn ? 'অ্যান্ড্রয়েড ওভারলে অনুমতি দিন' : 'Grant Android Overlay'}</span>
                      </button>
                    )}
                  </div>

                  <div className="mt-2.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                    {overlayCaps.hasNativeAndroidBridge
                      ? isBn
                        ? 'অ্যান্ড্রয়েড নেটিভ ওভারলে ও ফোরগ্রাউন্ড ভয়েস সার্ভিস সাপোর্ট প্রস্তুত।'
                        : 'Native Android Cross-App Overlay & Foreground Service bridge detected.'
                      : overlayCaps.supportsDocumentPiP || overlayCaps.supportsVideoPiP
                        ? isBn
                          ? 'ব্রাউজার ভাসমান Picture-in-Picture ওভারলে ও ব্যাকগ্রাউন্ড অডিও সমর্থিত।'
                          : 'Browser Cross-App Picture-in-Picture Floating Orb & Background Audio supported.'
                        : isBn
                          ? 'এই ডিভাইস ব্রাউজারে সিস্টেম-ওয়াইড ওভারলে সীমিত, তবে অ্যাপের ভেতরে ভাসমান অর্ব ও ব্যাকগ্রাউন্ড কল চলবে।'
                          : 'System-wide PiP overlay is restricted on this browser; in-app floating orb remains active.'}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'image' && (
              <div className={groupCardCls}>
                <SettingRow
                  icon={<ImagePlus className="h-4 w-4" />}
                  badgeTone="bg-amber-500/14 text-amber-600 dark:text-amber-400"
                  title={isBn ? 'ডিফল্ট ইমেজ মোড' : 'Default Image Mode'}
                  description={
                    isBn ? 'ইমেজ স্টুডিওতে ছবি তৈরির জন্য ব্যবহৃত হয়' : 'Used by Image Studio'
                  }
                  control={
                    <select
                      value={settings.image.defaultModel}
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          image: {
                            ...settings.image,
                            defaultModel: e.target.value as UserSettings['image']['defaultModel'],
                          },
                        })
                      }
                      className={selectCls}
                    >
                      <option value="gemini-3.1-flash-lite-image">
                        {isBn ? 'Mafia ইমেজ ফাস্ট (দ্রুত)' : 'Mafia Image Fast'}
                      </option>
                      <option value="gemini-nano-banana-2.1">
                        {isBn ? 'Mafia ইমেজ আল্ট্রা (হাই কোয়ালিটি)' : 'Mafia Image Ultra'}
                      </option>
                    </select>
                  }
                />

                <SettingRow
                  icon={<Sparkles className="h-4 w-4" />}
                  badgeTone="bg-[#10A37F]/14 text-[#10A37F]"
                  title={isBn ? 'ছবির মান (রেজোলিউশন)' : 'Image Quality'}
                  description={isBn ? 'আউটপুট রেজোলিউশন প্রিসেট' : 'Resolution preset'}
                  control={
                    <select
                      value={settings.image.quality}
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          image: {
                            ...settings.image,
                            quality: e.target.value as UserSettings['image']['quality'],
                          },
                        })
                      }
                      className={selectCls}
                    >
                      <option value="1K">1K</option>
                      <option value="2K">2K</option>
                      <option value="4K">4K</option>
                    </select>
                  }
                />

                <SettingRow
                  icon={<Sliders className="h-4 w-4" />}
                  badgeTone="bg-indigo-500/14 text-indigo-600 dark:text-indigo-400"
                  title={isBn ? 'ডিফল্ট অনুপাত (Aspect Ratio)' : 'Default Aspect Ratio'}
                  description={isBn ? 'ছবির মাপ নির্ধারণ করুন' : 'Default canvas proportions'}
                  control={
                    <select
                      value={settings.image.aspectRatio}
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          image: {
                            ...settings.image,
                            aspectRatio: e.target.value as UserSettings['image']['aspectRatio'],
                          },
                        })
                      }
                      className={selectCls}
                    >
                      <option value="1:1">{isBn ? '১:১ বর্গাকার' : '1:1 Square'}</option>
                      <option value="16:9">{isBn ? '১৬:৯ প্রশস্ত' : '16:9 Wide'}</option>
                      <option value="9:16">{isBn ? '৯:১৬ মোবাইল / রিলস' : '9:16 Vertical'}</option>
                      <option value="4:3">4:3</option>
                      <option value="3:4">3:4</option>
                    </select>
                  }
                />

                <ToggleRow
                  icon={<Download className="h-4 w-4" />}
                  badgeTone="bg-emerald-500/14 text-emerald-600 dark:text-emerald-400"
                  title={isBn ? 'তৈরি করা ছবি অটো সেভ' : 'Auto-Save Generated Images'}
                  description={
                    isBn
                      ? 'ইমেজ স্টুডিওতে তৈরি ছবি স্বয়ংক্রিয়ভাবে ফাইল লাইব্রেরিতে রাখুন'
                      : 'Automatically store Image Studio results in Files library'
                  }
                  checked={settings.image.autoSaveToLibrary}
                  onChange={(v) =>
                    void commit({ ...settings, image: { ...settings.image, autoSaveToLibrary: v } })
                  }
                />
              </div>
            )}

            {activeTab === 'video' && (
              <div className={groupCardCls}>
                <SettingRow
                  icon={<Film className="h-4 w-4" />}
                  badgeTone="bg-rose-500/14 text-rose-600 dark:text-rose-400"
                  title={isBn ? 'ডিফল্ট ভিডিও কোয়ালিটি' : 'Default Video Quality'}
                  description={
                    isBn ? 'ভিডিও স্টুডিওর রেজোলিউশন সেটিং' : 'Resolution preset for Video Studio'
                  }
                  control={
                    <select
                      value={settings.video.quality}
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          video: {
                            ...settings.video,
                            quality: e.target.value as UserSettings['video']['quality'],
                          },
                        })
                      }
                      className={selectCls}
                    >
                      <option value="480p">480p</option>
                      <option value="720p">720p HD</option>
                      <option value="1080p">1080p Full HD</option>
                    </select>
                  }
                />

                <SettingRow
                  icon={<Download className="h-4 w-4" />}
                  badgeTone="bg-sky-500/14 text-sky-600 dark:text-sky-400"
                  title={isBn ? 'ডিফল্ট এক্সপোর্ট ফরম্যাট' : 'Default Export Format'}
                  description={isBn ? 'ভিডিও সেভ করার ফরম্যাট' : 'Container used by video exporter'}
                  control={
                    <select
                      value={settings.video.exportFormat}
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          video: {
                            ...settings.video,
                            exportFormat: e.target.value as UserSettings['video']['exportFormat'],
                          },
                        })
                      }
                      className={selectCls}
                    >
                      <option value="mp4">MP4 (H.264)</option>
                      <option value="webm">WebM (VP9)</option>
                      <option value="mov">MOV</option>
                    </select>
                  }
                />

                <ToggleRow
                  icon={<MessageSquare className="h-4 w-4" />}
                  badgeTone="bg-[#10A37F]/14 text-[#10A37F]"
                  title={isBn ? 'অটো সাবটাইটেল তৈরি' : 'Auto-Generate Subtitles'}
                  description={
                    isBn
                      ? 'ভিডিও থেকে স্বয়ংক্রিয়ভাবে সাবটাইটেল তৈরি করুন'
                      : 'Default preference for automatic subtitle transcription'
                  }
                  checked={settings.video.autoSubtitles}
                  onChange={(v) =>
                    void commit({ ...settings, video: { ...settings.video, autoSubtitles: v } })
                  }
                />

                <SettingRow
                  icon={<Sliders className="h-4 w-4" />}
                  badgeTone="bg-violet-500/14 text-violet-600 dark:text-violet-400"
                  title={isBn ? 'সাবটাইটেল স্টাইল' : 'Subtitle Style'}
                  description={isBn ? 'ক্যাপশন প্রদর্শনের ধরন' : 'Caption rendering style'}
                  control={
                    <select
                      value={settings.video.subtitleStyle}
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          video: {
                            ...settings.video,
                            subtitleStyle: e.target.value as UserSettings['video']['subtitleStyle'],
                          },
                        })
                      }
                      className={selectCls}
                    >
                      <option value="bottom-bar">
                        {isBn ? 'ক্লাসিক নিচের বার' : 'Classic Bottom Bar'}
                      </option>
                      <option value="minimal">{isBn ? 'পরিষ্কার ও মিনিমাল' : 'Minimal Clean'}</option>
                      <option value="bold">{isBn ? 'বোল্ড ও স্পষ্ট' : 'Bold High-Contrast'}</option>
                    </select>
                  }
                />
              </div>
            )}

            {activeTab === 'privacy' && (
              <div className="space-y-4">
                <div className={groupCardCls}>
                  <ToggleRow
                    icon={<Lock className="h-4 w-4" />}
                    badgeTone="bg-teal-500/14 text-teal-600 dark:text-teal-400"
                    title={isBn ? 'তথ্য সম্পূর্ণ ব্যক্তিগত রাখুন' : 'Opt Out of Model Improvement'}
                    description={
                      isBn
                        ? 'আপনার সব কথোপকথন কেবল আপনার অ্যাকাউন্টেই সীমাবদ্ধ রাখুন'
                        : 'Keep conversations strictly private to your workspace'
                    }
                    checked={settings.privacy.improveModelOptOut}
                    onChange={(v) =>
                      void commit({
                        ...settings,
                        privacy: { ...settings.privacy, improveModelOptOut: v },
                      })
                    }
                  />

                  <div className="px-4 py-3.5">
                    <div className="text-sm font-medium">
                      {isBn ? 'কথোপকথন ব্যবস্থাপনা' : 'Conversation Management'}
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleClearConversations('trash')}
                        className="min-h-[42px] rounded-xl border border-black/10 bg-[#F7F7F8] px-3.5 py-2 text-xs font-medium hover:bg-black/5 active:scale-95 dark:border-white/12 dark:bg-[#262626]"
                      >
                        {isBn ? 'ট্র্যাশ খালি করুন' : 'Empty Trash'}
                      </button>
                      {!confirmClearAll ? (
                        <button
                          type="button"
                          onClick={() => setConfirmClearAll(true)}
                          className="min-h-[42px] rounded-xl border border-red-500/30 px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-500/10 active:scale-95 dark:text-red-400"
                        >
                          {isBn ? 'সব চ্যাট মুছুন' : 'Delete All Conversations'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleClearConversations('all')}
                          className="min-h-[42px] rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white active:scale-95"
                        >
                          {isBn ? 'নিশ্চিত হয়ে মুছুন' : 'Confirm Delete All'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center">
                    <div>
                      <div className="text-sm font-medium">{isBn ? 'ডেটা এক্সপোর্ট' : 'Data Export'}</div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">
                        {isBn
                          ? 'আপনার সব চ্যাট ও সেটিংস ডাউনলোড করুন'
                          : 'Download all conversations, settings, and metadata'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void downloadAuthedFile('/api/export', 'mafia-ai-export.json').catch((err) =>
                          setErrorMsg(
                            err instanceof Error
                              ? err.message
                              : isBn
                                ? 'এক্সপোর্ট করা যায়নি।'
                                : 'Export failed.'
                          )
                        )
                      }
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-black/10 bg-[#F7F7F8] px-3.5 py-2 text-xs font-medium hover:bg-black/5 active:scale-95 dark:border-white/12 dark:bg-[#262626]"
                    >
                      <Download className="h-3.5 w-3.5" /> {isBn ? 'JSON ডাউনলোড' : 'Export JSON'}
                    </button>
                  </div>
                </div>

                {/* Active Sessions */}
                <div className="rounded-2xl border border-black/8 bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#1E1E1E]">
                  <div className="mb-2.5 flex items-center justify-between">
                    <div className="text-sm font-medium">
                      {isBn ? `সক্রিয় সেশন (${sessions.length})` : `Active Sessions (${sessions.length})`}
                    </div>
                    <button
                      type="button"
                      onClick={onGoToProfile}
                      className="text-xs font-medium text-[#10A37F] hover:underline"
                    >
                      {isBn ? 'অ্যাকাউন্ট নিরাপত্তা →' : 'Account Security →'}
                    </button>
                  </div>
                  <div className="space-y-2">
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className="flex min-h-[48px] items-center justify-between rounded-xl border border-black/8 bg-[#F7F7F8] px-3 py-2 text-xs dark:border-white/10 dark:bg-[#262626]"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium">
                            {s.userAgent.slice(0, 48)}{' '}
                            {s.isCurrent ? (isBn ? '(বর্তমান)' : '(Current)') : ''}
                          </div>
                          <div className="text-[11px] text-neutral-400">{s.ipAddress}</div>
                        </div>
                        {!s.isCurrent && (
                          <button
                            type="button"
                            onClick={() => void handleRevokeSession(s.id)}
                            className="ml-2 shrink-0 font-medium text-red-600 hover:underline dark:text-red-400"
                          >
                            {isBn ? 'বাতিল' : 'Revoke'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Account Deletion */}
                <form
                  onSubmit={handleDeleteAccount}
                  className="rounded-2xl border border-red-500/20 bg-white p-4 shadow-2xs dark:border-red-500/20 dark:bg-[#1E1E1E]"
                >
                  <div className="text-sm font-medium text-red-600 dark:text-red-400">
                    {isBn ? 'অ্যাকাউন্ট মুছে ফেলুন' : 'Delete Account'}
                  </div>
                  <div className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                    {isBn
                      ? 'এটি আপনার অ্যাকাউন্ট, চ্যাট ইতিহাস ও ফাইল চিরতরে মুছে দেবে।'
                      : 'Permanently deletes your account, chat history, and uploaded files.'}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {!user.isGuest && (
                      <input
                        type="password"
                        required
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        placeholder={isBn ? 'পাসওয়ার্ড নিশ্চিত করুন' : 'Confirm password'}
                        className="min-h-[42px] rounded-xl border border-black/10 bg-[#F7F7F8] px-3 py-2 text-xs outline-none dark:border-white/12 dark:bg-[#262626]"
                      />
                    )}
                    <button
                      type="submit"
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 active:scale-95"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> {isBn ? 'অ্যাকাউন্ট মুছুন' : 'Delete Account'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {activeTab === 'notifications' && (
              <div className={groupCardCls}>
                <ToggleRow
                  icon={<BellRing className="h-4 w-4" />}
                  badgeTone="bg-violet-500/14 text-violet-600 dark:text-violet-400"
                  title={isBn ? 'ডেস্কটপ / ব্রাউজার এলার্ট' : 'Desktop Alerts'}
                  description={
                    isBn
                      ? 'ট্যাব ব্যাকগ্রাউন্ডে থাকলে উত্তর শেষে নোটিফিকেশন দেখান'
                      : 'Show browser notification when long responses finish while tab is unfocused'
                  }
                  checked={settings.notifications.desktopAlerts}
                  onChange={async (v) => {
                    if (v && 'Notification' in window && Notification.permission !== 'granted') {
                      await Notification.requestPermission();
                    }
                    await commit({
                      ...settings,
                      notifications: { ...settings.notifications, desktopAlerts: v },
                    });
                  }}
                />
                <ToggleRow
                  icon={<Volume2 className="h-4 w-4" />}
                  badgeTone="bg-[#10A37F]/14 text-[#10A37F]"
                  title={isBn ? 'সাউন্ড ইফেক্ট' : 'Sound Effects'}
                  description={
                    isBn
                      ? 'উত্তর তৈরি শেষ হলে হালকা সাউন্ড বাজান'
                      : 'Play a soft chime when AI responses complete'
                  }
                  checked={settings.notifications.soundEffects}
                  onChange={(v) => {
                    if (v) playSoftChime();
                    void commit({
                      ...settings,
                      notifications: { ...settings.notifications, soundEffects: v },
                    });
                  }}
                />
                <ToggleRow
                  icon={<Gauge className="h-4 w-4" />}
                  badgeTone="bg-amber-500/14 text-amber-600 dark:text-amber-400"
                  title={isBn ? 'ব্যবহার সতর্কতা' : 'Usage Alerts'}
                  description={
                    isBn
                      ? 'ফাইল বা ব্যবহার সীমার কাছাকাছি গেলে জানান'
                      : 'Notify when approaching service or upload limits'
                  }
                  checked={settings.notifications.usageAlerts}
                  onChange={(v) =>
                    void commit({
                      ...settings,
                      notifications: { ...settings.notifications, usageAlerts: v },
                    })
                  }
                />
                <ToggleRow
                  icon={<ShieldCheck className="h-4 w-4" />}
                  badgeTone="bg-teal-500/14 text-teal-600 dark:text-teal-400"
                  title={isBn ? 'নিরাপত্তা নোটিফিকেশন' : 'Security Notifications'}
                  description={
                    isBn
                      ? 'নতুন লগইন ও পাসওয়ার্ড পরিবর্তনের এলার্ট দেখান'
                      : 'Alert on new sign-ins and password updates'
                  }
                  checked={settings.notifications.securityAlerts}
                  onChange={(v) =>
                    void commit({
                      ...settings,
                      notifications: { ...settings.notifications, securityAlerts: v },
                    })
                  }
                />
              </div>
            )}

            {/* Explicit Save Confirmation Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/8 bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#1E1E1E]">
              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                {isBn
                  ? 'সব পরিবর্তন স্বয়ংক্রিয়ভাবে এবং এই বাটনে আপনার অ্যাকাউন্টে সেভ থাকে।'
                  : 'All changes persist directly to your Mafia AI account.'}
              </span>
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  void commit(
                    {
                      ...settings,
                      general: {
                        ...settings.general,
                        customInstructions: customInstructionsDraft,
                      },
                    },
                    isBn ? 'সব সেটিংস সফলভাবে সেভ হয়েছে' : 'All settings saved'
                  )
                }
                className="inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl bg-[#10A37F] px-5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#0E9272] active:scale-95 disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>{isBn ? 'সব সেটিংস সেভ করুন' : 'Save Settings'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
