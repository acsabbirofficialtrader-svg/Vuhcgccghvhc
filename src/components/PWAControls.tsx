import React, { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export const PWAInstallButton: React.FC<{ isBn?: boolean; compact?: boolean }> = ({
  isBn = true,
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#10A37F]/40 bg-[#10A37F]/12 px-3 text-xs font-semibold text-[#10A37F] transition hover:bg-[#10A37F]/20"
        title={isBn ? 'মোবাইল স্ক্রিনে ইনস্টল করুন' : 'Install on Mobile Screen'}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {isBn ? 'অ্যাপ ইনস্টল' : 'Install App'}
        </span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-black/12 px-2.5 text-xs font-medium text-neutral-700 transition hover:bg-black/5 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/8"
        title={isBn ? 'মোবাইল স্ক্রিনে শর্টকাট যোগ করুন' : 'Add to Mobile Screen'}
      >
        <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#10A37F]" />
        <span className={compact ? 'hidden md:inline' : ''}>
          {isBn ? 'হোম স্ক্রিন' : 'Home App'}
        </span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-black/10 bg-white p-5 text-[#0D0D0D] shadow-2xl dark:border-white/15 dark:bg-[#1B1B1B] dark:text-[#ECECEC]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold">
                {isBn ? 'মোবাইল স্ক্রিনে Mafia AI যোগ করুন' : 'Add Mafia AI to Home Screen'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-black/5 dark:hover:bg-white/10"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed whitespace-pre-line text-neutral-600 dark:text-neutral-300">
              {isIOS
                ? isBn
                  ? '১. নিচে Safari-এর Share বাটনে ট্যাপ করুন।\n২. স্ক্রল করে "Add to Home Screen" চাপুন — তাহলেই আপনার ফোনের স্ক্রিনে গোল Mafia AI অ্যাপ আইকন চলে আসবে।'
                  : '1. Tap the Share icon in Safari.\n2. Tap "Add to Home Screen" to place the circular Mafia AI app icon on your phone.'
                : isBn
                  ? '১. ব্রাউজারের মেনু (⋮) ওপেন করুন।\n২. "Install app" বা "Add to Home screen" চাপুন — তাহলেই গোল Mafia AI আইকন মোবাইল স্ক্রিনে সেট হয়ে যাবে।'
                  : '1. Open browser menu (⋮).\n2. Tap "Install app" or "Add to Home screen" to launch Mafia AI directly from your mobile screen.'}
            </p>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full rounded-xl bg-[#10A37F] py-2 text-xs font-semibold text-white transition hover:opacity-90"
            >
              {isBn ? 'বুঝেছি' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{ isBn?: boolean }> = ({ isBn = true }) => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-[60] flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg">
      <WifiOff className="h-3.5 w-3.5" />
      <span>{isBn ? 'অফলাইন মোড — ইন্টারনেট সংযোগ নেই' : 'Offline Mode'}</span>
    </div>
  );
};
