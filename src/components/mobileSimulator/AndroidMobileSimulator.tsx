import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BatteryCharging,
  Bell,
  BellOff,
  Bluetooth,
  Check,
  ChevronLeft,
  ChevronUp,
  Circle,
  Download,
  Lock,
  Moon,
  Power,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { bundleFilesForClientPreview } from '../../lib/previewBundler';
import type { BuilderProject } from '../../types';
import { AndroidAppIcon, BUILTIN_APPS_META, BUILTIN_APP_MAP, GeneratedAppBadge } from './androidIcons';
import type { BuiltinAppId, InstalledGeneratedApp } from './androidTypes';
import { BuiltInAndroidAppRenderer } from './BuiltInAndroidApps';
import {
  clearIsolatedAppStorage,
  getIsolatedAppStorage,
  setIsolatedAppStorage,
  useAndroidSimulatorState,
  WALLPAPER_PRESETS,
} from './useAndroidSimulatorState';

export interface AndroidMobileSimulatorProps {
  activeProject: BuilderProject | null;
  activeProjectPreviewHtml: string;
  previewTargetEntry: string;
  previewRefreshKey: number;
  isBn: boolean;
  onSyncActiveProjectRuntimeData?: (projectId: string, data: Record<string, string>) => void;
  onPreviewError?: (message: string) => void;
}

export const AndroidMobileSimulator: React.FC<AndroidMobileSimulatorProps> = ({
  activeProject,
  activeProjectPreviewHtml,
  previewTargetEntry,
  previewRefreshKey,
  isBn: hostIsBn,
  onSyncActiveProjectRuntimeData,
  onPreviewError,
}) => {
  const {
    state,
    setState,
    updateSettings,
    setLocked,
    setHomePage,
    setWallpaper,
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
  } = useAndroidSimulatorState(hostIsBn ? 'bn' : 'en');

  const isBn = state.settings.language === 'bn';

  // Shell overlays
  const [shadeOpen, setShadeOpen] = useState(false);
  const [shadeHistoryTab, setShadeHistoryTab] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerSearch, setDrawerSearch] = useState('');
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [splashApp, setSplashApp] = useState<InstalledGeneratedApp | null>(null);
  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState(false);
  const [longPressMenu, setLongPressMenu] = useState<
    | { kind: 'builtin'; id: BuiltinAppId; title: string }
    | { kind: 'generated'; app: InstalledGeneratedApp }
    | null
  >(null);
  const [pendingDialTarget, setPendingDialTarget] = useState<{ name: string; phone: string } | null>(null);
  const [pendingSmsTarget, setPendingSmsTarget] = useState<{ name: string; phone: string } | null>(null);

  // Live Clock synced with 12h/24h setting
  const [nowDate, setNowDate] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNowDate(new Date()), 10000);
    return () => window.clearInterval(id);
  }, []);

  const formattedTime = useMemo(() => {
    return nowDate.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: state.settings.timeFormat === '12h',
    });
  }, [nowDate, state.settings.timeFormat]);

  const formattedDate = useMemo(() => {
    return nowDate.toLocaleDateString(isBn ? 'bn-BD' : 'en-US', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
    });
  }, [nowDate, isBn]);

  const activeWallpaper = useMemo(() => {
    return WALLPAPER_PRESETS.find((w) => w.id === state.settings.wallpaper) || WALLPAPER_PRESETS[0];
  }, [state.settings.wallpaper]);

  // Registered back callback for current built-in app
  const builtinBackRef = useRef<(() => boolean) | null>(null);
  const registerBackHandler = useCallback((fn: (() => boolean) | null) => {
    builtinBackRef.current = fn;
  }, []);

  // Isolated iframe refs keyed by generated app id
  const genIframeRefs = useRef<Record<string, HTMLIFrameElement | null>>({});

  // Cache bundled preview HTML per open generated app task with strictly isolated per-app storage
  const openGeneratedApps = useMemo(() => {
    const tasks = state.openTasks.filter((t) => t.kind === 'generated');
    return tasks
      .map((t) => state.installedApps.find((a) => a.id === t.id))
      .filter((a): a is InstalledGeneratedApp => Boolean(a));
  }, [state.openTasks, state.installedApps]);

  const generatedBundles = useMemo(() => {
    const map: Record<string, string> = {};
    for (const app of openGeneratedApps) {
      // If activeProject matches this installed app and has live unsaved preview edits, bundle latest activeProject files
      if (activeProject && app.id === activeProject.id) {
        map[app.id] = activeProjectPreviewHtml;
      } else {
        const isolatedSeed = getIsolatedAppStorage(app.id);
        map[app.id] = bundleFilesForClientPreview(app.files, app.entryHtml, {
          initialRuntimeData: isolatedSeed,
        });
      }
    }
    return map;
  }, [openGeneratedApps, activeProject, activeProjectPreviewHtml]);

  // Track if activeProject is currently running as live preview (either installed or previewed directly)
  const isActiveProjectInstalled = useMemo(() => {
    if (!activeProject) return false;
    return state.installedApps.some((a) => a.id === activeProject.id);
  }, [activeProject, state.installedApps]);

  const activeProjectInstalledEntry = useMemo(() => {
    if (!activeProject) return undefined;
    return state.installedApps.find((a) => a.id === activeProject.id);
  }, [activeProject, state.installedApps]);

  const hasUpdateForActiveProject = useMemo(() => {
    if (!activeProject || !activeProjectInstalledEntry) return false;
    return activeProjectInstalledEntry.version !== activeProject.currentVersion;
  }, [activeProject, activeProjectInstalledEntry]);

  // Launch generated app with authentic Android Splash Screen transition
  const launchGeneratedWithSplash = useCallback(
    (app: InstalledGeneratedApp) => {
      setRecentsOpen(false);
      setDrawerOpen(false);
      setShadeOpen(false);
      setSplashApp(app);
      openGeneratedApp(app);
      window.setTimeout(() => {
        setSplashApp((cur) => (cur?.id === app.id ? null : cur));
      }, 520);
    },
    [openGeneratedApp]
  );

  // Sync mobile simulator cleanly when activeProject or target preview entry switches — prevents stale cross-app bleeding
  const lastProjectSyncRef = useRef<string>('');
  useEffect(() => {
    if (!activeProject) return;
    const syncSig = `${activeProject.id}:${activeProject.currentVersion}:${activeProject.targetType}:${previewTargetEntry}`;
    if (lastProjectSyncRef.current === syncSig) return;
    lastProjectSyncRef.current = syncSig;

    const shouldAutoLaunchAndroid =
      activeProject.targetType === 'android' || previewTargetEntry === 'android_preview.html';

    if (shouldAutoLaunchAndroid) {
      setRecentsOpen(false);
      setDrawerOpen(false);
      setShadeOpen(false);
      const installed = installProjectApp(activeProject, true);
      setSplashApp(installed);
      window.setTimeout(() => {
        setSplashApp((cur) => (cur?.id === installed.id ? null : cur));
      }, 420);
    } else if (
      state.activeTaskKey?.startsWith('generated:') &&
      state.activeTaskKey !== `generated:${activeProject.id}`
    ) {
      // Clear unrelated previous generated app task when switching to another project
      goHome();
    }
  }, [activeProject, previewTargetEntry, installProjectApp, goHome, state.activeTaskKey]);

  // Listen for iframe messages with strict source isolation
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (!ev.data || typeof ev.data !== 'object') return;
      if (ev.data.type === 'mafia-phone-exit-to-home') {
        goHome();
        return;
      }
      if (ev.data.type === 'mafia-preview-error' && onPreviewError) {
        onPreviewError(String(ev.data.message || 'Runtime preview error'));
        return;
      }
      if (ev.data.type === 'mafia-app-storage-sync') {
        const payload = ev.data.data;
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return;
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
          if (typeof k === 'string' && typeof v === 'string') clean[k] = v;
        }
        // Identify exact source iframe so cross-app data leakage is impossible
        const matchedAppId = Object.keys(genIframeRefs.current).find(
          (id) => genIframeRefs.current[id]?.contentWindow === ev.source
        );
        if (matchedAppId) {
          setIsolatedAppStorage(matchedAppId, clean);
          if (activeProject && matchedAppId === activeProject.id && onSyncActiveProjectRuntimeData) {
            onSyncActiveProjectRuntimeData(matchedAppId, clean);
          }
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [goHome, activeProject, onSyncActiveProjectRuntimeData, onPreviewError]);

  // Unified Android Hardware Navigation Bar Handler (Back / Home / Recents)
  const handleHardwareNav = useCallback(
    (btn: 'back' | 'home' | 'recents') => {
      if (state.locked) return;
      setLongPressMenu(null);

      if (btn === 'home') {
        setShadeOpen(false);
        setDrawerOpen(false);
        setRecentsOpen(false);
        setSplashApp(null);
        if (state.activeTaskKey?.startsWith('generated:')) {
          const genId = state.activeTaskKey.replace('generated:', '');
          try {
            genIframeRefs.current[genId]?.contentWindow?.postMessage({ type: 'mafia-phone-home' }, '*');
          } catch {
            // ignore
          }
        }
        goHome();
        return;
      }

      if (btn === 'recents') {
        setShadeOpen(false);
        setDrawerOpen(false);
        setRecentsOpen((r) => !r);
        return;
      }

      // btn === 'back'
      if (shadeOpen) {
        setShadeOpen(false);
        return;
      }
      if (recentsOpen) {
        setRecentsOpen(false);
        return;
      }
      if (drawerOpen) {
        setDrawerOpen(false);
        return;
      }
      if (!state.activeTaskKey) {
        if (state.homePage > 0) setHomePage(0);
        return;
      }
      if (state.activeTaskKey.startsWith('builtin:')) {
        if (builtinBackRef.current && builtinBackRef.current()) {
          return;
        }
        goHome();
        return;
      }
      if (state.activeTaskKey.startsWith('generated:')) {
        const genId = state.activeTaskKey.replace('generated:', '');
        const win = genIframeRefs.current[genId]?.contentWindow;
        if (win) {
          try {
            win.postMessage({ type: 'mafia-phone-back' }, '*');
            return;
          } catch {
            // fallback to home
          }
        }
        goHome();
      }
    },
    [state.locked, state.activeTaskKey, state.homePage, shadeOpen, recentsOpen, drawerOpen, goHome, setHomePage]
  );

  // Gesture Support (Touch + Mouse Pointer Swipe)
  const statusSwipeStartY = useRef<number | null>(null);
  const homeSwipeStart = useRef<{ x: number; y: number } | null>(null);
  const lockSwipeStartY = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  const startIconPress = (item: { kind: 'builtin'; id: BuiltinAppId; title: string } | { kind: 'generated'; app: InstalledGeneratedApp }) => {
    longPressTriggeredRef.current = false;
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setLongPressMenu(item);
    }, 480);
  };

  const endIconPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const activeTask = state.openTasks.find((t) => t.taskKey === state.activeTaskKey) || null;

  const drawerFilteredBuiltin = useMemo(() => {
    const q = drawerSearch.trim().toLowerCase();
    return BUILTIN_APPS_META.filter(
      (a) =>
        !q ||
        a.nameEn.toLowerCase().includes(q) ||
        a.nameBn.toLowerCase().includes(q) ||
        a.id.includes(q)
    );
  }, [drawerSearch]);

  const drawerFilteredInstalled = useMemo(() => {
    const q = drawerSearch.trim().toLowerCase();
    return state.installedApps.filter(
      (a) =>
        !q ||
        a.name.toLowerCase().includes(q) ||
        a.packageName.toLowerCase().includes(q)
    );
  }, [drawerSearch, state.installedApps]);

  const homePage0Apps = BUILTIN_APPS_META.filter((a) => !a.dockDefault && a.page === 0);
  const homePage1Apps = BUILTIN_APPS_META.filter((a) => !a.dockDefault && a.page === 1);
  const dockApps = BUILTIN_APPS_META.filter((a) => a.dockDefault);

  const brightnessOpacity = Math.max(0, Math.min(0.68, (100 - state.settings.brightness) / 100));

  return (
    <div className="relative flex max-h-full flex-col items-center justify-center py-1 select-none">
      {/* Realistic Android Smartphone Chassis */}
      <div className="relative flex h-[min(770px,calc(100vh-146px))] w-[368px] max-w-full flex-col rounded-[44px] border-[6px] border-[#262E3D] bg-[#040507] p-2 shadow-[0_24px_64px_rgba(0,0,0,0.9)] ring-1 ring-white/10">
        {/* Hardware Side Buttons (Volume Up/Down & Power Lock) */}
        <button
          type="button"
          onClick={() => updateSettings({ volumeLevel: Math.min(100, state.settings.volumeLevel + 10) })}
          className="absolute -right-[9px] top-24 h-12 w-[4px] rounded-r bg-[#3B475C] hover:bg-emerald-400"
          title={isBn ? 'ভলিউম +' : 'Volume Up'}
          aria-label="Volume Up"
        />
        <button
          type="button"
          onClick={() => updateSettings({ volumeLevel: Math.max(0, state.settings.volumeLevel - 10) })}
          className="absolute -right-[9px] top-38 h-10 w-[4px] rounded-r bg-[#3B475C] hover:bg-emerald-400"
          title={isBn ? 'ভলিউম -' : 'Volume Down'}
          aria-label="Volume Down"
        />
        <button
          type="button"
          onClick={() => {
            if (state.settings.lockScreenEnabled) {
              setLocked(!state.locked);
              setPinEntry('');
              setPinError(false);
            }
          }}
          className="absolute -right-[9px] top-52 h-11 w-[4px] rounded-r bg-[#475569] hover:bg-amber-400"
          title={isBn ? 'পাওয়ার / লক স্ক্রিন' : 'Power / Lock Screen'}
          aria-label="Power Button"
        />

        {/* Inner OLED Screen */}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[34px] bg-black">
          {/* Top Android Status Bar (Tap or Swipe Down for Quick Settings & Notifications) */}
          <div
            onPointerDown={(e) => {
              statusSwipeStartY.current = e.clientY;
            }}
            onPointerUp={(e) => {
              if (statusSwipeStartY.current !== null && e.clientY - statusSwipeStartY.current > 18) {
                setShadeOpen(true);
              }
              statusSwipeStartY.current = null;
            }}
            onClick={() => {
              if (!state.locked) setShadeOpen((s) => !s);
            }}
            role="button"
            tabIndex={0}
            aria-label="Android Status Bar"
            className="relative z-30 flex h-7 shrink-0 cursor-pointer items-center justify-between bg-black/95 px-5 text-[11px] font-semibold text-white"
          >
            <div className="flex items-center gap-1.5">
              <span className="font-mono tabular-nums">{formattedTime}</span>
              {state.notifications.length > 0 && !state.settings.dndEnabled && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              )}
              {state.settings.dndEnabled && <BellOff className="h-2.5 w-2.5 text-rose-400" />}
            </div>

            {/* Punch-Hole Front Camera */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1.5 h-3.5 w-3.5 -translate-x-1/2 rounded-full border border-slate-800 bg-[#050505] ring-1 ring-white/5"
            />

            <div className="flex items-center gap-1.5 text-[10px]">
              {state.settings.soundMode === 'silent' && <VolumeX className="h-3 w-3 text-slate-400" />}
              <span className="font-mono text-slate-200">5G</span>
              {state.settings.wifiEnabled ? (
                <Wifi className="h-3 w-3 text-white" />
              ) : (
                <WifiOff className="h-3 w-3 text-slate-500" />
              )}
              <div className="flex items-center gap-0.5">
                <BatteryCharging className="h-3.5 w-3.5 text-emerald-400" />
                <span className="font-mono tabular-nums">{state.settings.batteryPercent}%</span>
              </div>
            </div>
          </div>

          {/* Main Screen Surface */}
          <div className="relative min-h-0 flex-1 overflow-hidden bg-[#050608]">
            {/* 1. LOCK SCREEN */}
            {state.locked && (
              <div
                onPointerDown={(e) => {
                  lockSwipeStartY.current = e.clientY;
                }}
                onPointerUp={(e) => {
                  if (
                    !state.settings.pinEnabled &&
                    lockSwipeStartY.current !== null &&
                    lockSwipeStartY.current - e.clientY > 40
                  ) {
                    setLocked(false);
                  }
                  lockSwipeStartY.current = null;
                }}
                className="relative z-20 flex h-full flex-col justify-between p-6 text-white"
                style={{ background: activeWallpaper.cssBackground }}
              >
                <div className="pt-4 text-center">
                  <Lock className="mx-auto mb-2 h-5 w-5 text-white/70" />
                  <div className="font-mono text-5xl font-bold tracking-tight tabular-nums">{formattedTime}</div>
                  <div className="mt-1 text-xs font-medium text-slate-300">{formattedDate}</div>
                </div>

                {state.notifications.length > 0 && (
                  <div className="space-y-1.5">
                    {state.notifications.slice(0, 2).map((n) => (
                      <div key={n.id} className="rounded-2xl border border-white/15 bg-black/55 px-3 py-2 backdrop-blur-md">
                        <p className="text-[10px] font-bold text-emerald-400">{n.appName}</p>
                        <p className="truncate text-xs font-semibold">{n.title}</p>
                      </div>
                    ))}
                  </div>
                )}

                {state.settings.pinEnabled ? (
                  <div className="space-y-2 rounded-3xl border border-white/15 bg-black/65 p-3 backdrop-blur-md">
                    <p className="text-center text-[11px] font-semibold text-slate-200">
                      {pinError ? (isBn ? 'ভুল PIN! আবার চেষ্টা করুন' : 'Wrong PIN') : isBn ? 'PIN দিন' : 'Enter PIN'}
                    </p>
                    <div className="text-center font-mono text-lg tracking-[0.4em] text-emerald-400">
                      {'•'.repeat(pinEntry.length) || '____'}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'].map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            setPinError(false);
                            if (k === 'C') {
                              setPinEntry('');
                            } else if (k === 'OK') {
                              if (pinEntry === state.settings.pinCode) {
                                setLocked(false);
                                setPinEntry('');
                              } else {
                                setPinError(true);
                                setPinEntry('');
                              }
                            } else {
                              const next = pinEntry + k;
                              setPinEntry(next);
                              if (next === state.settings.pinCode) {
                                setLocked(false);
                                setPinEntry('');
                              }
                            }
                          }}
                          className="rounded-xl bg-white/10 py-1.5 font-mono text-xs font-bold hover:bg-white/20"
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLocked(false)}
                    className="mx-auto flex flex-col items-center gap-1 rounded-full border border-white/20 bg-white/10 px-6 py-2 text-xs font-semibold backdrop-blur-md transition hover:bg-white/20"
                  >
                    <ChevronUp className="h-4 w-4 animate-bounce" />
                    <span>{isBn ? 'আনলক করতে সোয়াইপ বা ট্যাপ করুন' : 'Swipe or tap to unlock'}</span>
                  </button>
                )}
              </div>
            )}

            {/* 2. KEEP-ALIVE GENERATED APP SANDBOXES */}
            {!state.locked &&
              openGeneratedApps.map((app) => {
                const isFocused = state.activeTaskKey === `generated:${app.id}` && !recentsOpen;
                return (
                  <div
                    key={app.id}
                    className={isFocused ? 'absolute inset-0 z-10 h-full w-full bg-[#050608]' : 'hidden'}
                  >
                    <iframe
                      ref={(el) => {
                        genIframeRefs.current[app.id] = el;
                      }}
                      key={`${app.id}-v${app.version}-${activeProject?.id === app.id ? previewTargetEntry : app.entryHtml}-${previewRefreshKey}`}
                      title={app.name}
                      sandbox="allow-scripts allow-forms allow-modals"
                      srcDoc={generatedBundles[app.id] || ''}
                      className="h-full w-full bg-[#050608]"
                    />
                  </div>
                );
              })}

            {/* 3. BUILT-IN ANDROID APP LAYER */}
            {!state.locked && activeTask?.kind === 'builtin' && !recentsOpen && (
              <div className="absolute inset-0 z-10 h-full w-full bg-[#080B11]">
                <BuiltInAndroidAppRenderer
                  appId={activeTask.id as BuiltinAppId}
                  state={state}
                  setState={setState}
                  updateSettings={updateSettings}
                  setWallpaper={setWallpaper}
                  openBuiltinApp={(id) => {
                    setRecentsOpen(false);
                    setDrawerOpen(false);
                    openBuiltinApp(id);
                  }}
                  openGeneratedApp={launchGeneratedWithSplash}
                  installProjectApp={(proj, autoOpen) => {
                    const installed = installProjectApp(proj, autoOpen);
                    if (autoOpen) {
                      setSplashApp(installed);
                      window.setTimeout(() => {
                        setSplashApp((c) => (c?.id === installed.id ? null : c));
                      }, 520);
                    }
                    return installed;
                  }}
                  uninstallApp={uninstallApp}
                  clearAppStorage={clearIsolatedAppStorage}
                  clearNotifications={clearNotifications}
                  saveCapturedPhoto={saveCapturedPhoto}
                  deletePhoto={deletePhoto}
                  deleteFile={deleteFile}
                  resetAllSimulatorData={resetAllSimulatorData}
                  activeProject={activeProject}
                  activeProjectPreviewHtml={activeProjectPreviewHtml}
                  registerBackHandler={registerBackHandler}
                  pendingDialTarget={pendingDialTarget}
                  onConsumeDialTarget={() => setPendingDialTarget(null)}
                  pendingSmsTarget={pendingSmsTarget}
                  onConsumeSmsTarget={() => setPendingSmsTarget(null)}
                  onCallContact={(name, phone) => {
                    setPendingDialTarget({ name, phone });
                    openBuiltinApp('phone');
                  }}
                  onMessageContact={(name, phone) => {
                    setPendingSmsTarget({ name, phone });
                    openBuiltinApp('messages');
                  }}
                />
              </div>
            )}

            {/* 4. SPLASH SCREEN WHEN LAUNCHING GENERATED APP */}
            {splashApp && (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#04060A] p-6 text-center text-white animate-fadeIn">
                <div className="scale-110 transition-transform">
                  <GeneratedAppBadge
                    name={splashApp.name}
                    iconColor={splashApp.iconColor}
                    iconSymbol={splashApp.iconSymbol}
                    iconSvgDataUrl={splashApp.iconSvgDataUrl}
                    sizeClass="h-20 w-20 rounded-[24px]"
                  />
                </div>
                <h3 className="mt-4 font-display text-lg font-bold tracking-tight">{splashApp.name}</h3>
                <p className="mt-1 font-mono text-[10px] text-slate-400">{splashApp.packageName}</p>
                <div className="mt-6 h-1 w-28 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full w-2/3 animate-pulse rounded-full bg-[#10A37F]" />
                </div>
              </div>
            )}

            {/* 5. HOME SCREEN LAUNCHER (Multi-page + Widgets + Installed Apps + Dock) */}
            {!state.locked && !state.activeTaskKey && !recentsOpen && (
              <div
                onPointerDown={(e) => {
                  homeSwipeStart.current = { x: e.clientX, y: e.clientY };
                }}
                onPointerUp={(e) => {
                  if (!homeSwipeStart.current) return;
                  const dx = e.clientX - homeSwipeStart.current.x;
                  const dy = e.clientY - homeSwipeStart.current.y;
                  homeSwipeStart.current = null;
                  if (Math.abs(dy) > 48 && Math.abs(dy) > Math.abs(dx)) {
                    if (dy < -48) setDrawerOpen(true);
                    else if (dy > 48) setShadeOpen(true);
                  } else if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
                    if (dx < -48) setHomePage(1);
                    else if (dx > 48) setHomePage(0);
                  }
                }}
                className="flex h-full flex-col justify-between px-4 pt-3 pb-2.5 text-white"
                style={{ background: activeWallpaper.cssBackground }}
              >
                {/* Top Section: Widgets & App Pages */}
                <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar">
                  {state.homePage === 0 ? (
                    <>
                      {/* Clock & Weather Widget */}
                      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/30 px-3.5 py-2.5 backdrop-blur-md">
                        <div>
                          <div className="font-mono text-2xl font-bold leading-none tabular-nums">
                            {formattedTime}
                          </div>
                          <div className="mt-1 text-[10px] font-medium text-slate-300">{formattedDate}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openBuiltinApp('clock')}
                          className="text-right"
                        >
                          <div className="text-sm font-bold">29°C 🌤️</div>
                          <div className="text-[10px] text-slate-300">{isBn ? 'ঢাকা' : 'Dhaka'}</div>
                        </button>
                      </div>

                      {/* Google Search Pill Widget */}
                      <button
                        type="button"
                        onClick={() => openBuiltinApp('google')}
                        className="mt-2.5 flex w-full items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-left text-xs text-slate-200 backdrop-blur-md transition hover:bg-white/15"
                      >
                        <Search className="h-3.5 w-3.5 text-sky-400" />
                        <span className="flex-1 truncate text-[11px]">
                          {isBn ? 'Google-এ খুঁজুন...' : 'Search Google...'}
                        </span>
                        <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                      </button>

                      {/* AI Builder Project Installer / Quick Launch Card */}
                      {activeProject && (
                        <div className="mt-2.5 flex items-center gap-2.5 rounded-2xl border border-emerald-500/35 bg-emerald-950/45 p-2.5 backdrop-blur-md">
                          <GeneratedAppBadge
                            name={activeProject.androidConfig.appName || activeProject.name}
                            iconColor={activeProject.androidConfig.iconColor}
                            iconSymbol={activeProject.androidConfig.iconSymbol}
                            sizeClass="h-10 w-10 rounded-xl shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-white">
                              {activeProject.androidConfig.appName || activeProject.name}
                            </p>
                            <p className="truncate text-[10px] text-emerald-300">
                              {isActiveProjectInstalled
                                ? hasUpdateForActiveProject
                                  ? isBn
                                    ? `আপডেট প্রস্তুত (v${activeProject.currentVersion})`
                                    : `Update available (v${activeProject.currentVersion})`
                                  : isBn
                                    ? 'ইনস্টল্ড অ্যাপ'
                                    : 'Installed on Phone'
                                : isBn
                                  ? 'ফোনে ইনস্টল করুন'
                                  : 'Install generated app'}
                            </p>
                          </div>
                          {isActiveProjectInstalled && activeProjectInstalledEntry ? (
                            <div className="flex shrink-0 gap-1">
                              {hasUpdateForActiveProject && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const app = installProjectApp(activeProject, true);
                                    setSplashApp(app);
                                    window.setTimeout(() => setSplashApp(null), 520);
                                  }}
                                  className="rounded-lg bg-amber-500 px-2 py-1 text-[10px] font-bold text-black"
                                >
                                  {isBn ? 'আপডেট' : 'Update'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => launchGeneratedWithSplash(activeProjectInstalledEntry)}
                                className="rounded-lg bg-[#10A37F] px-2.5 py-1 text-[10px] font-bold text-white"
                              >
                                {isBn ? 'খুলুন' : 'Open'}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                const app = installProjectApp(activeProject, true);
                                setSplashApp(app);
                                window.setTimeout(() => setSplashApp(null), 520);
                              }}
                              className="flex shrink-0 items-center gap-1 rounded-lg bg-[#10A37F] px-2.5 py-1 text-[10px] font-bold text-white shadow"
                            >
                              <Download className="h-3 w-3" />
                              <span>{isBn ? 'ইনস্টল' : 'Install'}</span>
                            </button>
                          )}
                        </div>
                      )}

                      {/* Page 1 App Grid */}
                      <div className="mt-3 grid grid-cols-4 gap-x-2 gap-y-3">
                        {homePage0Apps.map((meta) => (
                          <button
                            key={meta.id}
                            type="button"
                            onPointerDown={() =>
                              startIconPress({
                                kind: 'builtin',
                                id: meta.id,
                                title: isBn ? meta.nameBn : meta.nameEn,
                              })
                            }
                            onPointerUp={endIconPress}
                            onPointerLeave={endIconPress}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setLongPressMenu({
                                kind: 'builtin',
                                id: meta.id,
                                title: isBn ? meta.nameBn : meta.nameEn,
                              });
                            }}
                            onClick={() => {
                              if (!longPressTriggeredRef.current) openBuiltinApp(meta.id);
                            }}
                            className="group flex flex-col items-center gap-1"
                          >
                            <div className="transition-transform group-hover:scale-105 group-active:scale-95">
                              <AndroidAppIcon appId={meta.id} sizeClass="h-12 w-12 rounded-[15px]" />
                            </div>
                            <span className="line-clamp-1 text-center text-[10px] font-medium text-slate-100">
                              {isBn ? meta.nameBn : meta.nameEn}
                            </span>
                          </button>
                        ))}
                      </div>
                    </>
                  ) : (
                    /* Page 2: Utility Apps + All Installed AI Generated Apps */
                    <div className="space-y-3 pt-1">
                      <div className="grid grid-cols-4 gap-x-2 gap-y-3.5">
                        {homePage1Apps.map((meta) => (
                          <button
                            key={meta.id}
                            type="button"
                            onPointerDown={() =>
                              startIconPress({
                                kind: 'builtin',
                                id: meta.id,
                                title: isBn ? meta.nameBn : meta.nameEn,
                              })
                            }
                            onPointerUp={endIconPress}
                            onPointerLeave={endIconPress}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setLongPressMenu({
                                kind: 'builtin',
                                id: meta.id,
                                title: isBn ? meta.nameBn : meta.nameEn,
                              });
                            }}
                            onClick={() => {
                              if (!longPressTriggeredRef.current) openBuiltinApp(meta.id);
                            }}
                            className="group flex flex-col items-center gap-1"
                          >
                            <div className="transition-transform group-hover:scale-105 group-active:scale-95">
                              <AndroidAppIcon appId={meta.id} sizeClass="h-12 w-12 rounded-[15px]" />
                            </div>
                            <span className="line-clamp-1 text-center text-[10px] font-medium text-slate-100">
                              {isBn ? meta.nameBn : meta.nameEn}
                            </span>
                          </button>
                        ))}

                        {state.installedApps.map((app) => (
                          <button
                            key={app.id}
                            type="button"
                            onPointerDown={() => startIconPress({ kind: 'generated', app })}
                            onPointerUp={endIconPress}
                            onPointerLeave={endIconPress}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setLongPressMenu({ kind: 'generated', app });
                            }}
                            onClick={() => {
                              if (!longPressTriggeredRef.current) launchGeneratedWithSplash(app);
                            }}
                            className="group relative flex flex-col items-center gap-1"
                          >
                            <div className="relative transition-transform group-hover:scale-105 group-active:scale-95">
                              <GeneratedAppBadge
                                name={app.name}
                                iconColor={app.iconColor}
                                iconSymbol={app.iconSymbol}
                                iconSvgDataUrl={app.iconSvgDataUrl}
                                sizeClass="h-12 w-12 rounded-[15px]"
                              />
                              <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-black bg-[#10A37F]" />
                            </div>
                            <span className="line-clamp-1 text-center text-[10px] font-medium text-slate-100">
                              {app.name}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Installed AI Apps Row on Page 1 if any exist */}
                  {state.homePage === 0 && state.installedApps.length > 0 && (
                    <div className="mt-3">
                      <p className="mb-1.5 text-[9px] font-bold tracking-wider uppercase text-slate-400">
                        {isBn ? 'ইনস্টল করা অ্যাপস' : 'Installed Apps'}
                      </p>
                      <div className="grid grid-cols-4 gap-2">
                        {state.installedApps.slice(0, 4).map((app) => (
                          <button
                            key={app.id}
                            type="button"
                            onPointerDown={() => startIconPress({ kind: 'generated', app })}
                            onPointerUp={endIconPress}
                            onPointerLeave={endIconPress}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setLongPressMenu({ kind: 'generated', app });
                            }}
                            onClick={() => {
                              if (!longPressTriggeredRef.current) launchGeneratedWithSplash(app);
                            }}
                            className="group relative flex flex-col items-center gap-1"
                          >
                            <GeneratedAppBadge
                              name={app.name}
                              iconColor={app.iconColor}
                              iconSymbol={app.iconSymbol}
                              iconSvgDataUrl={app.iconSvgDataUrl}
                              sizeClass="h-11 w-11 rounded-[14px]"
                            />
                            <span className="line-clamp-1 text-center text-[10px] font-medium text-slate-100">
                              {app.name}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Page Dots + App Drawer Handle + Android Dock */}
                <div className="pt-1.5">
                  <div className="mb-1.5 flex items-center justify-center gap-3">
                    {[0, 1].map((pg) => (
                      <button
                        key={pg}
                        type="button"
                        onClick={() => setHomePage(pg)}
                        aria-label={`Home Page ${pg + 1}`}
                        className={`h-1.5 rounded-full transition-all ${
                          state.homePage === pg ? 'w-4 bg-white' : 'w-1.5 bg-white/35'
                        }`}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() => setDrawerOpen(true)}
                      className="ml-2 flex items-center gap-0.5 rounded-full bg-white/10 px-2 py-0.5 text-[9px] font-semibold text-slate-200 hover:bg-white/20"
                    >
                      <ChevronUp className="h-2.5 w-2.5" />
                      <span>{isBn ? 'সব অ্যাপ' : 'Apps'}</span>
                    </button>
                  </div>

                  <div className="rounded-3xl border border-white/10 bg-black/45 px-3 py-2 backdrop-blur-md">
                    <div className="flex items-center justify-around">
                      {dockApps.map((meta) => (
                        <button
                          key={meta.id}
                          type="button"
                          onClick={() => openBuiltinApp(meta.id)}
                          className="transition-transform hover:scale-110 active:scale-95"
                          title={isBn ? meta.nameBn : meta.nameEn}
                        >
                          <AndroidAppIcon appId={meta.id} sizeClass="h-11 w-11 rounded-[14px]" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 6. SWIPE-UP APP DRAWER */}
            {!state.locked && drawerOpen && !recentsOpen && (
              <div className="absolute inset-0 z-25 flex flex-col bg-[#060911]/95 p-3.5 text-white backdrop-blur-xl">
                <div className="mb-2 flex items-center gap-2">
                  <div className="flex flex-1 items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5">
                    <Search className="h-3.5 w-3.5 text-slate-400" />
                    <input
                      value={drawerSearch}
                      onChange={(e) => setDrawerSearch(e.target.value)}
                      placeholder={isBn ? 'সব অ্যাপ খুঁজুন...' : 'Search all apps...'}
                      className="min-w-0 flex-1 bg-transparent text-xs outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      setDrawerSearch('');
                    }}
                    className="rounded-full bg-white/10 p-1.5 text-slate-300"
                    aria-label="Close App Drawer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 space-y-4 overflow-y-auto pt-1">
                  {drawerFilteredInstalled.length > 0 && (
                    <div>
                      <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                        {isBn ? 'AI ইনস্টল্ড অ্যাপস' : 'Installed AI Apps'}
                      </p>
                      <div className="grid grid-cols-4 gap-2.5">
                        {drawerFilteredInstalled.map((app) => (
                          <button
                            key={app.id}
                            type="button"
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setLongPressMenu({ kind: 'generated', app });
                            }}
                            onClick={() => launchGeneratedWithSplash(app)}
                            className="flex flex-col items-center gap-1"
                          >
                            <GeneratedAppBadge
                              name={app.name}
                              iconColor={app.iconColor}
                              iconSymbol={app.iconSymbol}
                              iconSvgDataUrl={app.iconSvgDataUrl}
                              sizeClass="h-11 w-11 rounded-[14px]"
                            />
                            <span className="line-clamp-1 text-center text-[10px]">{app.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {isBn ? 'অ্যান্ড্রয়েড অ্যাপস' : 'Android Apps'} ({drawerFilteredBuiltin.length})
                    </p>
                    <div className="grid grid-cols-4 gap-x-2 gap-y-3">
                      {drawerFilteredBuiltin.map((meta) => (
                        <button
                          key={meta.id}
                          type="button"
                          onClick={() => openBuiltinApp(meta.id)}
                          className="flex flex-col items-center gap-1"
                        >
                          <AndroidAppIcon appId={meta.id} sizeClass="h-11 w-11 rounded-[14px]" />
                          <span className="line-clamp-1 text-center text-[10px]">
                            {isBn ? meta.nameBn : meta.nameEn}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 7. RECENT APPS / TASK SWITCHER */}
            {!state.locked && recentsOpen && (
              <div className="absolute inset-0 z-25 flex flex-col justify-between bg-[#070A11]/95 p-4 text-white backdrop-blur-md">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-300">
                    {isBn ? 'সাম্প্রতিক অ্যাপস (Recents)' : 'Recent Apps'} ({state.openTasks.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setRecentsOpen(false)}
                    className="rounded-lg bg-white/10 px-2 py-1 text-[10px]"
                  >
                    {isBn ? 'বন্ধ' : 'Close'}
                  </button>
                </div>

                {state.openTasks.length === 0 ? (
                  <div className="my-auto text-center text-xs text-slate-400">
                    {isBn ? 'কোনো চলমান অ্যাপ নেই' : 'No recent apps running'}
                  </div>
                ) : (
                  <div className="my-2 flex-1 space-y-2.5 overflow-y-auto py-1">
                    {state.openTasks.map((task) => {
                      const genApp =
                        task.kind === 'generated'
                          ? state.installedApps.find((a) => a.id === task.id)
                          : undefined;
                      return (
                        <div
                          key={task.taskKey}
                          className="rounded-2xl border border-white/15 bg-[#0F1420] p-3 shadow-xl"
                        >
                          <div className="flex items-center gap-2.5">
                            {task.kind === 'builtin' ? (
                              <AndroidAppIcon appId={task.id as BuiltinAppId} sizeClass="h-10 w-10 rounded-xl" />
                            ) : genApp ? (
                              <GeneratedAppBadge
                                name={genApp.name}
                                iconColor={genApp.iconColor}
                                iconSymbol={genApp.iconSymbol}
                                iconSvgDataUrl={genApp.iconSvgDataUrl}
                                sizeClass="h-10 w-10 rounded-xl"
                              />
                            ) : null}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold">{task.title}</p>
                              <p className="truncate font-mono text-[10px] text-slate-400">{task.subtitle}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => closeTask(task.taskKey)}
                              className="rounded-lg bg-white/10 p-1.5 text-slate-300 hover:bg-red-950 hover:text-red-300"
                              title={isBn ? 'অ্যাপ বন্ধ করুন' : 'Close App'}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <div className="mt-2.5 flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setRecentsOpen(false);
                                if (task.kind === 'builtin') {
                                  openBuiltinApp(task.id as BuiltinAppId);
                                } else if (genApp) {
                                  openGeneratedApp(genApp);
                                }
                              }}
                              className="flex-1 rounded-xl bg-[#10A37F] py-1.5 text-[11px] font-bold text-white"
                            >
                              {isBn ? 'ফিরে যান' : 'Switch to App'}
                            </button>
                            {task.kind === 'generated' && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (genApp) launchGeneratedWithSplash(genApp);
                                }}
                                className="flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px]"
                              >
                                <RefreshCw className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    clearAllTasks();
                    setRecentsOpen(false);
                  }}
                  className="mx-auto rounded-full border border-white/15 bg-white/10 px-5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/20"
                >
                  {isBn ? 'সব বন্ধ করুন (Clear All)' : 'Clear All'}
                </button>
              </div>
            )}

            {/* 8. PULL-DOWN NOTIFICATION & QUICK SETTINGS SHADE */}
            {!state.locked && shadeOpen && (
              <div className="absolute inset-0 z-30 flex flex-col justify-between bg-[#070A12]/95 p-3.5 text-white backdrop-blur-xl">
                <div className="space-y-3 overflow-y-auto">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold">{formattedTime} · {formattedDate}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setShadeOpen(false);
                        openBuiltinApp('settings');
                      }}
                      className="rounded-lg bg-white/10 px-2 py-1 text-[10px] font-semibold"
                    >
                      {isBn ? 'সেটিংস' : 'Settings'}
                    </button>
                  </div>

                  {/* Quick Settings Tiles */}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => updateSettings({ wifiEnabled: !state.settings.wifiEnabled })}
                      className={`flex items-center gap-1.5 rounded-2xl px-2.5 py-2 text-left text-[10px] font-bold ${
                        state.settings.wifiEnabled ? 'bg-sky-600 text-white' : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      <Wifi className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Wi-Fi</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => updateSettings({ bluetoothEnabled: !state.settings.bluetoothEnabled })}
                      className={`flex items-center gap-1.5 rounded-2xl px-2.5 py-2 text-left text-[10px] font-bold ${
                        state.settings.bluetoothEnabled ? 'bg-indigo-600 text-white' : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      <Bluetooth className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Bluetooth</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => updateSettings({ dndEnabled: !state.settings.dndEnabled })}
                      className={`flex items-center gap-1.5 rounded-2xl px-2.5 py-2 text-left text-[10px] font-bold ${
                        state.settings.dndEnabled ? 'bg-rose-600 text-white' : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      <Moon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">DND</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const order: Array<'sound' | 'vibrate' | 'silent'> = ['sound', 'vibrate', 'silent'];
                        const next = order[(order.indexOf(state.settings.soundMode) + 1) % order.length];
                        updateSettings({ soundMode: next });
                      }}
                      className="flex items-center gap-1.5 rounded-2xl bg-white/10 px-2.5 py-2 text-left text-[10px] font-bold capitalize"
                    >
                      {state.settings.soundMode === 'silent' ? (
                        <VolumeX className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span className="truncate">{state.settings.soundMode}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => updateSettings({ batterySaver: !state.settings.batterySaver })}
                      className={`flex items-center gap-1.5 rounded-2xl px-2.5 py-2 text-left text-[10px] font-bold ${
                        state.settings.batterySaver ? 'bg-amber-600 text-white' : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      <BatteryCharging className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Saver</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShadeOpen(false);
                        setLocked(true);
                      }}
                      className="flex items-center gap-1.5 rounded-2xl bg-white/10 px-2.5 py-2 text-left text-[10px] font-bold"
                    >
                      <Power className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{isBn ? 'লক' : 'Lock'}</span>
                    </button>
                  </div>

                  {/* Brightness Slider */}
                  <div className="flex items-center gap-2 rounded-2xl bg-white/10 px-3 py-2">
                    <Sun className="h-3.5 w-3.5 text-amber-300" />
                    <input
                      type="range"
                      min={35}
                      max={100}
                      value={state.settings.brightness}
                      onChange={(e) => updateSettings({ brightness: Number(e.target.value) })}
                      className="flex-1 accent-emerald-400"
                      aria-label="Brightness Slider"
                    />
                    <span className="font-mono text-[10px]">{state.settings.brightness}%</span>
                  </div>

                  {/* Notifications Header */}
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShadeHistoryTab(false)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                          !shadeHistoryTab ? 'bg-white/20 text-white' : 'text-slate-400'
                        }`}
                      >
                        {isBn ? 'নোটিফিকেশন' : 'Notifications'} ({state.notifications.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setShadeHistoryTab(true)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                          shadeHistoryTab ? 'bg-white/20 text-white' : 'text-slate-400'
                        }`}
                      >
                        {isBn ? 'ইতিহাস' : 'History'} ({state.notificationHistory.length})
                      </button>
                    </div>
                    {!shadeHistoryTab && state.notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={clearNotifications}
                        className="text-[10px] font-semibold text-emerald-400"
                      >
                        {isBn ? 'সব মুছুন' : 'Clear all'}
                      </button>
                    )}
                  </div>

                  {/* Notification Items */}
                  <div className="space-y-1.5">
                    {(shadeHistoryTab ? state.notificationHistory : state.notifications).length === 0 ? (
                      <div className="rounded-xl bg-white/5 p-4 text-center text-[11px] text-slate-400">
                        <Bell className="mx-auto mb-1 h-4 w-4 opacity-50" />
                        {isBn ? 'কোনো নোটিফিকেশন নেই' : 'No notifications'}
                      </div>
                    ) : (
                      (shadeHistoryTab ? state.notificationHistory : state.notifications).slice(0, 8).map((n) => (
                        <div
                          key={n.id}
                          className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/5 p-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] font-bold text-emerald-400">{n.appName}</p>
                            <p className="truncate text-xs font-semibold">{n.title}</p>
                            <p className="text-[11px] text-slate-300">{n.body}</p>
                          </div>
                          {!shadeHistoryTab && (
                            <button
                              type="button"
                              onClick={() => dismissNotification(n.id)}
                              className="rounded p-1 text-slate-400 hover:text-white"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShadeOpen(false)}
                  className="mx-auto mt-2 flex items-center gap-1 rounded-full bg-white/10 px-5 py-1 text-[11px] font-semibold"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>{isBn ? 'বন্ধ করুন' : 'Close Shade'}</span>
                </button>
              </div>
            )}

            {/* 9. LONG-PRESS ICON CONTEXT MENU */}
            {longPressMenu && (
              <div
                onClick={() => setLongPressMenu(null)}
                className="absolute inset-0 z-35 flex items-center justify-center bg-black/70 p-6 backdrop-blur-sm"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-[230px] space-y-2 rounded-2xl border border-white/15 bg-[#101521] p-3 text-white shadow-2xl"
                >
                  <p className="truncate border-b border-white/10 pb-2 text-center text-xs font-bold">
                    {longPressMenu.kind === 'builtin' ? longPressMenu.title : longPressMenu.app.name}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const target = longPressMenu;
                      setLongPressMenu(null);
                      if (target.kind === 'builtin') openBuiltinApp(target.id);
                      else launchGeneratedWithSplash(target.app);
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    <span>{isBn ? 'অ্যাপ খুলুন' : 'Open App'}</span>
                  </button>
                  {longPressMenu.kind === 'generated' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          clearIsolatedAppStorage(longPressMenu.app.id);
                          setLongPressMenu(null);
                        }}
                        className="w-full rounded-xl bg-white/10 py-2 text-xs font-semibold"
                      >
                        {isBn ? 'ডাটা পরিষ্কার করুন' : 'Clear App Data'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          uninstallApp(longPressMenu.app.id);
                          setLongPressMenu(null);
                        }}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-red-950/80 py-2 text-xs font-bold text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{isBn ? 'আনইনস্টল করুন' : 'Uninstall'}</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setLongPressMenu(null)}
                    className="w-full rounded-xl py-1.5 text-[11px] text-slate-400 hover:text-white"
                  >
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                </div>
              </div>
            )}

            {/* Brightness Dimming Layer */}
            {brightnessOpacity > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-40 bg-black transition-opacity"
                style={{ opacity: brightnessOpacity }}
              />
            )}
          </div>

          {/* Real 3-Button Android Hardware Navigation Bar */}
          <div className="z-30 flex h-9 shrink-0 items-center justify-around border-t border-white/10 bg-black px-8 text-slate-300">
            <button
              type="button"
              onClick={() => handleHardwareNav('recents')}
              className={`flex h-7 w-11 items-center justify-center rounded-md transition ${
                recentsOpen ? 'bg-white/15 text-[#10A37F]' : 'hover:bg-white/10 active:scale-90'
              }`}
              title={isBn ? 'রিসেন্ট অ্যাপস' : 'Recent Apps'}
              aria-label="Android Recents"
            >
              <Square className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => handleHardwareNav('home')}
              className={`flex h-7 w-11 items-center justify-center rounded-md transition ${
                !state.activeTaskKey && !recentsOpen && !drawerOpen && !shadeOpen
                  ? 'bg-white/15 text-[#10A37F]'
                  : 'hover:bg-white/10 active:scale-90'
              }`}
              title={isBn ? 'হোম স্ক্রিন' : 'Home'}
              aria-label="Android Home"
            >
              <Circle className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => handleHardwareNav('back')}
              className="flex h-7 w-11 items-center justify-center rounded-md transition hover:bg-white/10 active:scale-90"
              title={isBn ? 'পিছনে যান' : 'Back'}
              aria-label="Android Back"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Subtle Helper Caption */}
      <div className="mt-1.5 flex items-center gap-2 text-[10px] text-slate-400">
        <span className="inline-flex items-center gap-1">
          <Check className="h-3 w-3 text-[#10A37F]" />
          {isBn
            ? 'স্ট্যাটাস বারে ট্যাপ: কুইক সেটিংস · আইকন চেপে ধরলে: অপশন'
            : 'Tap status bar: Quick Settings · Long-press icon: App options'}
        </span>
      </div>
    </div>
  );
};

// Re-export helper map cleanly if needed
export { BUILTIN_APP_MAP };
