export interface AndroidNativeOverlayBridge {
  hasOverlayPermission?: () => boolean;
  requestOverlayPermission?: () => void;
  startFloatingOverlay?: (payloadJson: string) => void;
  updateFloatingOverlay?: (payloadJson: string) => void;
  stopFloatingOverlay?: () => void;
  startBackgroundVoiceService?: () => void;
  stopBackgroundVoiceService?: () => void;
  startScreenShare?: () => boolean;
  stopScreenShare?: () => void;
}

declare global {
  interface Window {
    SweetexAndroidOverlay?: AndroidNativeOverlayBridge;
    documentPictureInPicture?: {
      requestWindow: (opts: { width: number; height: number }) => Promise<Window>;
    };
  }
}

export interface OverlayCapabilities {
  hasNativeAndroidBridge: boolean;
  nativeOverlayPermitted: boolean;
  supportsDocumentPiP: boolean;
  supportsVideoPiP: boolean;
  supportsDisplayMedia: boolean;
  supportsWakeLock: boolean;
  supportsNotifications: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  isAndroidBrowser: boolean;
}

export function getOverlayCapabilities(): OverlayCapabilities {
  const win = typeof window !== 'undefined' ? window : undefined;
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const doc = typeof document !== 'undefined' ? document : undefined;

  const bridge = win?.SweetexAndroidOverlay;
  const hasNativeAndroidBridge = Boolean(bridge);
  const nativeOverlayPermitted = bridge?.hasOverlayPermission ? Boolean(bridge.hasOverlayPermission()) : false;
  const supportsDocumentPiP = Boolean(win?.documentPictureInPicture);
  const supportsVideoPiP = Boolean(
    doc &&
      'pictureInPictureEnabled' in doc &&
      (doc.pictureInPictureEnabled || typeof HTMLVideoElement !== 'undefined')
  );
  const supportsDisplayMedia = Boolean(
    nav?.mediaDevices && typeof nav.mediaDevices.getDisplayMedia === 'function'
  );
  const supportsWakeLock = Boolean(nav && 'wakeLock' in nav);
  const supportsNotifications = Boolean(win && 'Notification' in win);
  const notificationPermission: NotificationPermission | 'unsupported' =
    supportsNotifications && typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  const isAndroidBrowser = Boolean(nav && /Android/i.test(nav.userAgent));

  return {
    hasNativeAndroidBridge,
    nativeOverlayPermitted,
    supportsDocumentPiP,
    supportsVideoPiP,
    supportsDisplayMedia,
    supportsWakeLock,
    supportsNotifications,
    notificationPermission,
    isAndroidBrowser,
  };
}

export function syncNativeAndroidOverlay(
  action: 'start' | 'update' | 'stop',
  state?: { status: string; isMuted: boolean; durationSec: number }
): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.SweetexAndroidOverlay;
  if (!bridge) return false;

  try {
    if (action === 'start') {
      bridge.startBackgroundVoiceService?.();
      bridge.startFloatingOverlay?.(JSON.stringify(state ?? {}));
      return true;
    }
    if (action === 'update') {
      bridge.updateFloatingOverlay?.(JSON.stringify(state ?? {}));
      return true;
    }
    bridge.stopFloatingOverlay?.();
    bridge.stopBackgroundVoiceService?.();
    return true;
  } catch {
    return false;
  }
}

export function requestNativeAndroidOverlayPermission(): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.SweetexAndroidOverlay;
  if (bridge?.requestOverlayPermission) {
    bridge.requestOverlayPermission();
    return true;
  }
  return false;
}

export function requestNativeAndroidScreenShare(active: boolean): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.SweetexAndroidOverlay;
  if (!bridge) return false;
  try {
    if (active && bridge.startScreenShare) {
      return Boolean(bridge.startScreenShare());
    }
    if (!active && bridge.stopScreenShare) {
      bridge.stopScreenShare();
      return true;
    }
  } catch {
    return false;
  }
  return false;
}
