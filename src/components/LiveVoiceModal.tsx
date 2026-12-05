import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toJpeg } from 'html-to-image';
import {
  Camera,
  ImagePlus,
  Minimize2,
  Monitor,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Send,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getMemoryAuthToken } from '../lib/api';
import {
  getOverlayCapabilities,
  requestNativeAndroidOverlayPermission,
  requestNativeAndroidScreenShare,
  syncNativeAndroidOverlay,
} from '../lib/androidOverlay';
import { computeRms, decodePcm24kBase64, encodePcm16kBase64 } from '../lib/audio';
import {
  createSilentAudioStream,
  formatMediaDeviceError,
  requestAudioInputStream,
  requestCameraStream,
} from '../lib/mediaDevices';
import type { PublicUser, UserSettings } from '../types';
import { BrandLogo } from './BrandLogo';
import { RealisticMicIcon } from './RealisticIcons';

export type CallStatus = 'connecting' | 'listening' | 'speaking' | 'interrupted' | 'error' | 'closed';

interface LiveVoiceModalProps {
  isOpen: boolean;
  isMinimized: boolean;
  onMinimizeChange: (minimized: boolean) => void;
  onClose: () => void;
  user: PublicUser;
  settings: UserSettings;
  onStatusChange?: (info: {
    active: boolean;
    status: CallStatus;
    isMuted: boolean;
    durationSec: number;
  }) => void;
  onSaveTranscriptToChat?: (
    userText: string,
    assistantText: string,
    voiceName?: string,
    userTimestamp?: string,
    assistantTimestamp?: string
  ) => void;
}

interface TranscriptEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export const LiveVoiceModal: React.FC<LiveVoiceModalProps> = ({
  isOpen,
  isMinimized,
  onMinimizeChange,
  onClose,
  user,
  settings,
  onStatusChange,
  onSaveTranscriptToChat,
}) => {
  const isBn = settings.general.language !== 'en';
  const [status, setStatus] = useState<CallStatus>('connecting');
  const [errorMsg, setErrorMsg] = useState('');
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('user');
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [screenShareMode, setScreenShareMode] = useState<'display' | 'app' | null>(null);
  const [screenPreviewUrl, setScreenPreviewUrl] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [quickText, setQuickText] = useState('');
  const [waveBars, setWaveBars] = useState<number[]>(Array(28).fill(0.14));
  const [orbPulseScale, setOrbPulseScale] = useState(1);
  const [orbEnergy, setOrbEnergy] = useState(0);
  const [orbBounceY, setOrbBounceY] = useState(0);

  const getInitialOrbPos = useCallback(() => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 400;
    const h = typeof window !== 'undefined' ? window.innerHeight : 760;
    try {
      const saved = localStorage.getItem('mafia_orb_pos');
      if (saved) {
        const parsed = JSON.parse(saved) as { x?: number; y?: number };
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return {
            x: Math.min(Math.max(8, parsed.x), Math.max(8, w - 96)),
            y: Math.min(Math.max(8, parsed.y), Math.max(8, h - 96)),
          };
        }
      }
    } catch {
      // ignore storage errors
    }
    return { x: Math.max(16, Math.round((w - 88) / 2)), y: 84 };
  }, []);

  // Free-draggable position for minimized pure round orb (saved across calls/pages)
  const [orbPos, setOrbPos] = useState<{ x: number; y: number }>(getInitialOrbPos);
  const latestOrbPosRef = useRef(orbPos);

  const draggingRef = useRef(false);
  const movedRef = useRef(false);
  const userDraggedOrbRef = useRef(false);
  const dragOffsetRef = useRef({ dx: 0, dy: 0 });

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const videoElemRef = useRef<HTMLVideoElement | null>(null);
  const captureVideoRef = useRef<HTMLVideoElement | null>(null);
  const videoIntervalRef = useRef<number | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const captureScreenVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenIntervalRef = useRef<number | null>(null);
  const lastScreenSigRef = useRef<{ sig: string; sentAt: number }>({ sig: '', sentAt: 0 });
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);

  // System-wide Cross-App Floating PiP Bubble refs
  const pipCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const pipStreamRef = useRef<MediaStream | null>(null);
  const pipDrawIntervalRef = useRef<number | null>(null);
  const docPipWindowRef = useRef<Window | null>(null);
  const logoImageRef = useRef<HTMLImageElement | null>(null);
  const orbEnergyRef = useRef(0);
  const pipPhaseRef = useRef(0);

  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);

  const smoothedEnergyRef = useRef(0);

  const isMicMutedRef = useRef(false);
  const isSpeakerMutedRef = useRef(false);
  const aiSpeakingRef = useRef(false);
  const geminiReadyRef = useRef(false);
  const playbackWatchdogRef = useRef<number | null>(null);
  const noiseFloorRef = useRef(0.0025);
  const micLevelRef = useRef(0);
  const aiLevelRef = useRef(0);
  const statusRef = useRef<CallStatus>('connecting');
  const transcriptsRef = useRef<TranscriptEntry[]>([]);
  const unsavedTurnRef = useRef<{ user: string; assistant: string }>({ user: '', assistant: '' });
  const unsavedTimeRef = useRef<{ user: string; assistant: string }>({ user: '', assistant: '' });
  const intentionalCloseRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const callStartedAtRef = useRef<number>(0);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const settingsRef = useRef(settings);
  const isBnRef = useRef(isBn);
  const onCloseRef = useRef(onClose);
  const onMinimizeChangeRef = useRef(onMinimizeChange);
  const onStatusChangeRef = useRef(onStatusChange);
  const onSaveTranscriptRef = useRef(onSaveTranscriptToChat);

  useEffect(() => {
    isBnRef.current = isBn;
  }, [isBn]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    onMinimizeChangeRef.current = onMinimizeChange;
  }, [onMinimizeChange]);

  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

  useEffect(() => {
    onSaveTranscriptRef.current = onSaveTranscriptToChat;
  }, [onSaveTranscriptToChat]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    onStatusChangeRef.current?.({
      active: isOpen,
      status,
      isMuted: isMicMuted,
      durationSec,
    });
  }, [isOpen, status, isMicMuted, durationSec]);

  useEffect(() => {
    settingsRef.current = settings;
    if (gainNodeRef.current && outputCtxRef.current) {
      gainNodeRef.current.gain.setValueAtTime(
        isSpeakerMutedRef.current ? 0 : settings.voice.voiceVolume,
        outputCtxRef.current.currentTime
      );
    }
  }, [settings]);

  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
  }, [isMicMuted]);

  useEffect(() => {
    isSpeakerMutedRef.current = isSpeakerMuted;
    if (gainNodeRef.current && outputCtxRef.current) {
      gainNodeRef.current.gain.setValueAtTime(
        isSpeakerMuted ? 0 : settingsRef.current.voice.voiceVolume,
        outputCtxRef.current.currentTime
      );
    }
  }, [isSpeakerMuted]);

  useEffect(() => {
    const img = new Image();
    img.src = '/mafia-logo.png';
    img.onload = () => {
      logoImageRef.current = img;
    };
  }, []);

  const drawPipOrbFrame = useCallback(() => {
    const canvas = pipCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    const cx = size / 2;
    const cy = size / 2;
    pipPhaseRef.current = (pipPhaseRef.current + 0.085) % (Math.PI * 2);

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#07090C';
    ctx.fillRect(0, 0, size, size);

    const energy = orbEnergyRef.current;
    const st = statusRef.current;
    const muted = isMicMutedRef.current;
    const primary = st === 'speaking' ? '#34D399' : muted ? '#EF4444' : '#10A37F';
    const secondary = st === 'speaking' ? '#38BDF8' : muted ? '#F87171' : '#38BDF8';

    // Outer radial plasma aura
    const glowR = 92 + energy * 34;
    const radial = ctx.createRadialGradient(cx, cy, 40, cx, cy, glowR + 24);
    radial.addColorStop(0, st === 'speaking' ? 'rgba(52, 211, 153, 0.55)' : muted ? 'rgba(239, 68, 68, 0.35)' : 'rgba(16, 163, 127, 0.45)');
    radial.addColorStop(0.65, 'rgba(56, 189, 248, 0.16)');
    radial.addColorStop(1, 'rgba(7, 9, 12, 0)');
    ctx.fillStyle = radial;
    ctx.beginPath();
    ctx.arc(cx, cy, glowR + 24, 0, Math.PI * 2);
    ctx.fill();

    // Smooth rotating luminous gradient ring
    const ringRadius = 90 + energy * 12;
    const grad = ctx.createLinearGradient(
      cx + Math.cos(pipPhaseRef.current) * ringRadius,
      cy + Math.sin(pipPhaseRef.current) * ringRadius,
      cx - Math.cos(pipPhaseRef.current) * ringRadius,
      cy - Math.sin(pipPhaseRef.current) * ringRadius
    );
    grad.addColorStop(0, primary);
    grad.addColorStop(0.5, secondary);
    grad.addColorStop(1, '#A7F3D0');

    ctx.lineWidth = 7 + energy * 5;
    ctx.strokeStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Circular Mafia AI logo core
    const logoRadius = 74 + energy * 10;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, logoRadius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (logoImageRef.current && logoImageRef.current.complete) {
      ctx.drawImage(
        logoImageRef.current,
        cx - logoRadius,
        cy - logoRadius,
        logoRadius * 2,
        logoRadius * 2
      );
    } else {
      ctx.fillStyle = '#0E1217';
      ctx.fillRect(cx - logoRadius, cy - logoRadius, logoRadius * 2, logoRadius * 2);
    }
    ctx.restore();
  }, []);

  const closeSystemPiP = useCallback(() => {
    if (pipDrawIntervalRef.current !== null) {
      window.clearInterval(pipDrawIntervalRef.current);
      pipDrawIntervalRef.current = null;
    }
    if (docPipWindowRef.current && !docPipWindowRef.current.closed) {
      try {
        docPipWindowRef.current.close();
      } catch {
        // ignore
      }
      docPipWindowRef.current = null;
    }
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {});
    }
    if (pipStreamRef.current) {
      pipStreamRef.current.getTracks().forEach((t) => t.stop());
      pipStreamRef.current = null;
    }
    if (pipVideoRef.current) {
      try {
        pipVideoRef.current.pause();
        pipVideoRef.current.srcObject = null;
      } catch {
        // ignore
      }
    }
  }, []);

  const ensureBackgroundPiPRunner = useCallback(() => {
    if (pipDrawIntervalRef.current === null) {
      drawPipOrbFrame();
      pipDrawIntervalRef.current = window.setInterval(drawPipOrbFrame, 65);
    }
    const vid = pipVideoRef.current;
    const canvas = pipCanvasRef.current;
    if (!vid || !canvas || typeof canvas.captureStream !== 'function') return null;

    if (!pipStreamRef.current) {
      pipStreamRef.current = canvas.captureStream(15);
      vid.srcObject = pipStreamRef.current;
    }
    try {
      (vid as HTMLVideoElement & { autoPictureInPicture?: boolean }).autoPictureInPicture = true;
    } catch {
      // ignore unsupported autoPictureInPicture
    }
    return vid;
  }, [drawPipOrbFrame]);

  const tryActivateFloatingPiP = useCallback(async () => {
    // 1) Desktop Chrome / Edge Document Picture-in-Picture (interactive floating round orb across all OS apps)
    if (window.documentPictureInPicture?.requestWindow) {
      try {
        if (docPipWindowRef.current && !docPipWindowRef.current.closed) {
          docPipWindowRef.current.focus();
          return;
        }
        const pipWin = await window.documentPictureInPicture.requestWindow({
          width: 148,
          height: 148,
        });
        docPipWindowRef.current = pipWin;
        pipWin.document.documentElement.style.cssText =
          'margin:0;padding:0;width:100%;height:100%;background:#07090C;overflow:hidden;';
        pipWin.document.body.style.cssText =
          'margin:0;padding:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#07090C;cursor:pointer;user-select:none;';
        pipWin.document.title = 'Mafia AI লাইভ কল';

        const wrap = pipWin.document.createElement('div');
        wrap.style.cssText =
          'position:relative;width:108px;height:108px;border-radius:9999px;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle, rgba(16,163,127,0.5) 0%, rgba(7,9,12,0) 74%);box-shadow:0 0 28px rgba(52,211,153,0.65);border:3px solid #34D399;';
        const img = pipWin.document.createElement('img');
        img.src = `${window.location.origin}/mafia-logo.png`;
        img.alt = 'Mafia AI';
        img.style.cssText = 'width:92px;height:92px;border-radius:9999px;object-fit:cover;display:block;';
        wrap.appendChild(img);
        pipWin.document.body.appendChild(wrap);

        const syncDocOrb = pipWin.setInterval(() => {
          const st = statusRef.current;
          const muted = isMicMutedRef.current;
          const scale = 1 + Math.min(0.18, orbEnergyRef.current * 0.22);
          wrap.style.transform = `scale(${scale.toFixed(3)})`;
          wrap.style.borderColor = st === 'speaking' ? '#34D399' : muted ? '#EF4444' : '#38BDF8';
          wrap.style.boxShadow =
            st === 'speaking'
              ? '0 0 34px rgba(52,211,153,0.85)'
              : muted
                ? '0 0 20px rgba(239,68,68,0.5)'
                : '0 0 24px rgba(56,189,248,0.6)';
        }, 70);

        wrap.addEventListener('click', () => {
          try {
            window.focus();
          } catch {
            // ignore
          }
          onMinimizeChangeRef.current(false);
          pipWin.close();
        });
        pipWin.addEventListener('pagehide', () => {
          pipWin.clearInterval(syncDocOrb);
          docPipWindowRef.current = null;
        });
        return;
      } catch {
        // Fallback smoothly to standard Video Picture-in-Picture below
      }
    }

    // 2) Android Chrome / Edge / PWA Video Canvas Picture-in-Picture (floats above other mobile apps!)
    const vid = ensureBackgroundPiPRunner();
    if (!vid) return;
    try {
      // Keep requestPictureInPicture synchronous within user gesture whenever pre-armed stream is already playing
      if (vid.paused) {
        await vid.play().catch(() => {});
      }
      if ('requestPictureInPicture' in vid && !document.pictureInPictureElement) {
        await vid.requestPictureInPicture();
      }
    } catch {
      // Blocked inside nested preview iframes; works automatically in standalone/PWA/mobile Chrome
    }
  }, [ensureBackgroundPiPRunner]);

  useEffect(() => {
    const onResize = () => {
      setOrbPos((p) => ({
        x: Math.min(Math.max(8, p.x), Math.max(8, window.innerWidth - 96)),
        y: Math.min(Math.max(8, p.y), Math.max(8, window.innerHeight - 96)),
      }));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const stopQueuedPlayback = useCallback(() => {
    if (playbackWatchdogRef.current !== null) {
      window.clearTimeout(playbackWatchdogRef.current);
      playbackWatchdogRef.current = null;
    }
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    aiSpeakingRef.current = false;
    aiLevelRef.current = 0;
  }, []);

  const stopVideoStream = useCallback(() => {
    if (videoIntervalRef.current !== null) {
      window.clearInterval(videoIntervalRef.current);
      videoIntervalRef.current = null;
    }
    if (videoStreamRef.current) {
      videoStreamRef.current.getTracks().forEach((t) => t.stop());
      videoStreamRef.current = null;
    }
    if (captureVideoRef.current) {
      captureVideoRef.current.pause();
      captureVideoRef.current.srcObject = null;
      captureVideoRef.current = null;
    }
    if (videoElemRef.current) {
      videoElemRef.current.pause();
      videoElemRef.current.srcObject = null;
    }
    setIsCameraOn(false);
  }, []);

  const stopScreenShare = useCallback(() => {
    if (screenIntervalRef.current !== null) {
      window.clearInterval(screenIntervalRef.current);
      screenIntervalRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (captureScreenVideoRef.current) {
      captureScreenVideoRef.current.pause();
      captureScreenVideoRef.current.srcObject = null;
      captureScreenVideoRef.current = null;
    }
    if (screenVideoRef.current) {
      screenVideoRef.current.pause();
      screenVideoRef.current.srcObject = null;
    }
    lastScreenSigRef.current = { sig: '', sentAt: 0 };
    requestNativeAndroidScreenShare(false);
    setIsScreenSharing(false);
    setScreenShareMode(null);
    setScreenPreviewUrl(null);
  }, []);

  const teardownAll = useCallback(() => {
    intentionalCloseRef.current = true;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
    closeSystemPiP();
    syncNativeAndroidOverlay('stop');
    stopQueuedPlayback();
    stopVideoStream();
    stopScreenShare();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
        processorRef.current.onaudioprocess = null;
      } catch {
        // ignore
      }
      processorRef.current = null;
    }

    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING) {
          wsRef.current.close();
        }
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
  }, [closeSystemPiP, stopQueuedPlayback, stopScreenShare, stopVideoStream]);

  const sanitizeMeaningful = (text: string) => {
    const trimmed = text.trim();
    const meaningful = trimmed.replace(/[\s.,!?।…\-–—_~•·:;'"`()[\]{}]+/g, '').trim();
    return meaningful ? trimmed : '';
  };

  const flushUnsavedTurn = useCallback(() => {
    const userPart = sanitizeMeaningful(unsavedTurnRef.current.user);
    const aiPart = sanitizeMeaningful(unsavedTurnRef.current.assistant);
    const userTs = unsavedTimeRef.current.user || new Date().toISOString();
    const aiTs = unsavedTimeRef.current.assistant || new Date().toISOString();
    unsavedTurnRef.current = { user: '', assistant: '' };
    unsavedTimeRef.current = { user: '', assistant: '' };
    if (!userPart && !aiPart) return;
    onSaveTranscriptRef.current?.(
      userPart,
      aiPart,
      settingsRef.current.voice.voiceName,
      userPart ? userTs : undefined,
      aiPart ? aiTs : undefined
    );
  }, []);

  const appendTranscript = useCallback((role: 'user' | 'assistant', chunkText: string) => {
    if (!chunkText) return;
    // Skip empty/dash/punctuation-only blips so "---" or phantom noise never appears in live transcript or chat log
    if (!unsavedTurnRef.current[role]) {
      const meaningful = chunkText.replace(/[\s.,!?।…\-–—_~•·:;'"`()[\]{}]+/g, '').trim();
      if (!meaningful) return;
    }
    if (!unsavedTurnRef.current[role]) {
      unsavedTimeRef.current[role] = new Date().toISOString();
    }
    unsavedTurnRef.current[role] = (unsavedTurnRef.current[role] + chunkText).replace(/\s+/g, ' ');
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      let next: TranscriptEntry[];
      if (last && last.role === role) {
        next = [
          ...prev.slice(0, -1),
          { ...last, text: (last.text + chunkText).replace(/\s+/g, ' ') },
        ];
      } else {
        next = [...prev, { id: `${Date.now()}-${Math.random()}`, role, text: chunkText.trimStart() }];
      }
      transcriptsRef.current = next;
      return next;
    });
  }, []);

  // Main WebSocket & audio lifecycle — stays connected even when minimized or backgrounded, with automatic recovery!
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    intentionalCloseRef.current = false;
    let reconnectAttempt = 0;
    callStartedAtRef.current = Date.now();

    setStatus('connecting');
    setErrorMsg('');
    setDurationSec(0);
    setTranscripts([]);
    transcriptsRef.current = [];
    unsavedTurnRef.current = { user: '', assistant: '' };

    // Register MediaSession metadata & action handlers so mobile lock/media controls can control the call
    if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: 'Mafia AI লাইভ কল',
          artist: 'Mafia AI ভয়েস অ্যাসিস্ট্যান্ট',
          album: 'Live Voice',
          artwork: [{ src: '/mafia-logo.png', sizes: '512x512', type: 'image/png' }],
        });
        navigator.mediaSession.setActionHandler('stop', () => {
          teardownAll();
          onMinimizeChangeRef.current(false);
          onCloseRef.current();
        });
        navigator.mediaSession.setActionHandler('pause', () => {
          setIsMicMuted(true);
        });
        navigator.mediaSession.setActionHandler('play', () => {
          setIsMicMuted(false);
        });
      } catch {
        // ignore unsupported browser mediaSession
      }
    }

    // Request Screen WakeLock while call is active
    const acquireWakeLock = () => {
      const navWake = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (navWake.wakeLock && !document.hidden) {
        navWake.wakeLock
          .request('screen')
          .then((sentinel) => {
            if (!cancelled) wakeLockRef.current = sentinel;
            else sentinel.release().catch(() => {});
          })
          .catch(() => {});
      }
    };
    acquireWakeLock();

    const resumeAudioContexts = () => {
      if (inputCtxRef.current?.state === 'suspended') {
        inputCtxRef.current.resume().catch(() => {});
      }
      if (outputCtxRef.current?.state === 'suspended') {
        outputCtxRef.current.resume().catch(() => {});
      }
    };

    const syncElapsedDuration = () => {
      if (!callStartedAtRef.current) return;
      const nextSec = Math.max(0, Math.floor((Date.now() - callStartedAtRef.current) / 1000));
      setDurationSec(nextSec);
      syncNativeAndroidOverlay('update', {
        status: statusRef.current,
        isMuted: isMicMutedRef.current,
        durationSec: nextSec,
      });
    };

    const timer = window.setInterval(syncElapsedDuration, 1000);

    const waveAnim = window.setInterval(() => {
      const rawLevel = Math.max(micLevelRef.current * 5.4, aiLevelRef.current * 5.2);
      const targetEnergy = Math.min(1, rawLevel + (statusRef.current === 'speaking' ? 0.24 : 0));
      smoothedEnergyRef.current = smoothedEnergyRef.current * 0.62 + targetEnergy * 0.38;
      const energy = smoothedEnergyRef.current;

      const t = performance.now() / 180;
      orbEnergyRef.current = energy;
      setOrbEnergy(energy);
      setOrbPulseScale(1 + Math.min(0.48, energy * 0.48));
      const bounceAmp = statusRef.current === 'speaking' ? 6 + Math.min(8, energy * 9) : energy > 0.08 ? 3.5 : 1.5;
      setOrbBounceY(Math.sin(t) * bounceAmp);
      setWaveBars((prev) =>
        prev.map((_, idx) => {
          const centerFactor = 1 - Math.abs(idx - (prev.length - 1) / 2) / (prev.length * 0.56);
          const jitter = 0.65 + Math.random() * 0.55;
          return Math.min(1, Math.max(0.1, Math.max(rawLevel, energy) * centerFactor * jitter + 0.1));
        })
      );
      micLevelRef.current *= 0.85;
      aiLevelRef.current *= 0.88;
    }, 45);

    const connectVoiceSocket = (micStream: MediaStream, inputCtx: AudioContext) => {
      if (cancelled || intentionalCloseRef.current) return;
      geminiReadyRef.current = false;
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        userId: user.id,
        userName: user.name,
        voice: settingsRef.current.voice.voiceName,
        lang: settingsRef.current.voice.speechLanguage,
        interrupt: String(settingsRef.current.voice.interruptionEnabled),
        mode: 'voice',
      });

      const ws = new WebSocket(`${wsProto}//${window.location.host}/api/live-call?${params.toString()}`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        reconnectAttempt = 0;
        setErrorMsg('');
        resumeAudioContexts();
        const token = getMemoryAuthToken();
        if (token) {
          ws.send(JSON.stringify({ type: 'auth', token }));
        }

        if (!processorRef.current) {
          const source = inputCtx.createMediaStreamSource(micStream);
          const processor = inputCtx.createScriptProcessor(2048, 1, 1);
          const silentSink = inputCtx.createGain();
          silentSink.gain.value = 0;

          processor.onaudioprocess = (event) => {
            event.outputBuffer.getChannelData(0).fill(0);
            const curWs = wsRef.current;
            if (!curWs || curWs.readyState !== WebSocket.OPEN || !geminiReadyRef.current) return;
            if (inputCtx.state === 'suspended') {
              void inputCtx.resume();
            }

            const inputSamples = event.inputBuffer.getChannelData(0);
            const rms = computeRms(inputSamples);

            if (isMicMutedRef.current) {
              micLevelRef.current = 0;
              const silence = new Float32Array(inputSamples.length);
              curWs.send(JSON.stringify({ type: 'audio', audio: encodePcm16kBase64(silence, inputCtx.sampleRate) }));
              return;
            }

            const outCtx = outputCtxRef.current;
            const aiStillPlaying = outCtx
              ? outCtx.currentTime < nextStartTimeRef.current - 0.02
              : activeSourcesRef.current.size > 0;

            if (!aiStillPlaying && aiSpeakingRef.current && activeSourcesRef.current.size === 0) {
              aiSpeakingRef.current = false;
            }

            // Only suppress mic upload while AI speaks if user explicitly disabled interruption (barge-in)
            if (!settingsRef.current.voice.interruptionEnabled && aiStillPlaying) {
              micLevelRef.current = 0;
              const silence = new Float32Array(inputSamples.length);
              curWs.send(
                JSON.stringify({ type: 'audio', audio: encodePcm16kBase64(silence, inputCtx.sampleRate) })
              );
              return;
            }

            // Stream continuous, unchopped PCM mic audio (browser echoCancellation/noiseSuppression preserves crisp Bengali speech)
            if (!aiStillPlaying && rms < 0.004) {
              noiseFloorRef.current = Math.min(0.0035, noiseFloorRef.current * 0.96 + rms * 0.04);
            }
            const uiSpeechThreshold = aiStillPlaying
              ? Math.max(0.015, noiseFloorRef.current * 3.5)
              : Math.max(0.002, noiseFloorRef.current * 1.5);
            micLevelRef.current = rms >= uiSpeechThreshold ? Math.max(micLevelRef.current, rms) : micLevelRef.current * 0.85;

            curWs.send(
              JSON.stringify({ type: 'audio', audio: encodePcm16kBase64(inputSamples, inputCtx.sampleRate) })
            );
          };

          source.connect(processor);
          processor.connect(silentSink);
          silentSink.connect(inputCtx.destination);
          processorRef.current = processor;
        }
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        const msg = JSON.parse(event.data as string) as {
          type?: string;
          data?: string;
          text?: string;
          error?: string;
        };

        if (msg.type === 'ready') {
          geminiReadyRef.current = true;
          setStatus('listening');
        } else if (msg.type === 'inputTranscript' && msg.text) {
          appendTranscript('user', msg.text);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          appendTranscript('assistant', msg.text);
        } else if (msg.type === 'audio' && msg.data && outputCtxRef.current && gainNodeRef.current) {
          if (playbackWatchdogRef.current !== null) {
            window.clearTimeout(playbackWatchdogRef.current);
            playbackWatchdogRef.current = null;
          }
          const outCtx = outputCtxRef.current;
          if (outCtx.state === 'suspended') {
            void outCtx.resume();
          }
          const float32 = decodePcm24kBase64(msg.data);
          aiLevelRef.current = Math.max(aiLevelRef.current, computeRms(float32));
          aiSpeakingRef.current = true;
          setStatus('speaking');

          const buffer = outCtx.createBuffer(1, float32.length, 24000);
          buffer.copyToChannel(float32, 0);

          const src = outCtx.createBufferSource();
          src.buffer = buffer;
          src.connect(gainNodeRef.current);

          const now = outCtx.currentTime;
          if (nextStartTimeRef.current < now || nextStartTimeRef.current > now + 12) {
            nextStartTimeRef.current = now + 0.015;
          }
          const startAt = nextStartTimeRef.current;
          src.start(startAt);
          nextStartTimeRef.current = startAt + buffer.duration;

          activeSourcesRef.current.add(src);
          src.onended = () => {
            activeSourcesRef.current.delete(src);
            if (activeSourcesRef.current.size === 0) {
              aiSpeakingRef.current = false;
              setStatus((prev) => (prev === 'speaking' ? 'listening' : prev));
            }
          };
        } else if (msg.type === 'interrupted') {
          stopQueuedPlayback();
          flushUnsavedTurn();
          setStatus('interrupted');
          setTimeout(() => {
            setStatus((prev) => (prev === 'interrupted' ? 'listening' : prev));
          }, 250);
        } else if (msg.type === 'turnComplete') {
          flushUnsavedTurn();
          const outCtx = outputCtxRef.current;
          const remainingSec = outCtx ? Math.max(0, nextStartTimeRef.current - outCtx.currentTime) : 0;
          if (activeSourcesRef.current.size === 0 || remainingSec <= 0.02) {
            aiSpeakingRef.current = false;
            setStatus('listening');
          } else {
            if (playbackWatchdogRef.current !== null) {
              window.clearTimeout(playbackWatchdogRef.current);
            }
            playbackWatchdogRef.current = window.setTimeout(() => {
              playbackWatchdogRef.current = null;
              aiSpeakingRef.current = false;
              setStatus((prev) => (prev === 'speaking' ? 'listening' : prev));
            }, Math.min(8000, Math.ceil(remainingSec * 1000) + 120));
          }
        } else if (msg.type === 'error') {
          setErrorMsg(msg.error || 'ভয়েস সংযোগে সমস্যা হয়েছে।');
          setStatus('error');
        } else if (msg.type === 'closed') {
          geminiReadyRef.current = false;
          flushUnsavedTurn();
          setStatus('closed');
        }
      };

      ws.onerror = () => {
        if (!cancelled && !intentionalCloseRef.current) {
          setErrorMsg(
            isBnRef.current
              ? 'নেটওয়ার্ক সংযোগ দুর্বল, পুনরায় চেষ্টা করা হচ্ছে...'
              : 'Network unstable, reconnecting...'
          );
        }
      };

      ws.onclose = () => {
        geminiReadyRef.current = false;
        stopQueuedPlayback();
        flushUnsavedTurn();
        if (!cancelled && !intentionalCloseRef.current && reconnectAttempt < 4) {
          reconnectAttempt += 1;
          setStatus('connecting');
          const delayMs = Math.min(6000, 1000 * reconnectAttempt);
          reconnectTimerRef.current = window.setTimeout(() => {
            connectVoiceSocket(micStream, inputCtx);
          }, delayMs);
        }
      };
    };

    const handleForegroundResume = () => {
      resumeAudioContexts();
      syncElapsedDuration();
      if (!document.hidden) {
        acquireWakeLock();
        if (
          !cancelled &&
          !intentionalCloseRef.current &&
          micStreamRef.current &&
          inputCtxRef.current &&
          (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED)
        ) {
          reconnectAttempt = 0;
          connectVoiceSocket(micStreamRef.current, inputCtxRef.current);
        }
      } else if (
        settingsRef.current.notifications.desktopAlerts &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification('Mafia AI লাইভ কল চলছে', {
            body: 'ব্যাকগ্রাউন্ডে ভয়েস সেশন সক্রিয় আছে। ফিরে আসতে ট্যাপ করুন।',
            icon: '/mafia-logo.png',
          });
        } catch {
          // ignore mobile Notification constructor limits
        }
      }
    };

    document.addEventListener('visibilitychange', handleForegroundResume);
    window.addEventListener('focus', handleForegroundResume);
    window.addEventListener('pageshow', handleForegroundResume);
    window.addEventListener('pointerdown', resumeAudioContexts);
    window.addEventListener('online', handleForegroundResume);

    (async () => {
      try {
        let micStream: MediaStream | null = null;
        let micUnavailableNotice = '';
        try {
          micStream = await requestAudioInputStream(settingsRef.current.voice.microphoneId);
        } catch (micErr) {
          const errName = micErr instanceof Error ? micErr.name : '';
          if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
            throw micErr;
          }
          micUnavailableNotice =
            settingsRef.current.general.language === 'en'
              ? 'No microphone detected — connected in listen, text & camera mode.'
              : 'মাইক্রোফোন পাওয়া যায়নি — আপনি শুনতে, টাইপ করতে ও ক্যামেরা/স্ক্রিন শেয়ার ব্যবহার করতে পারবেন।';
        }

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

        let inputCtx: AudioContext;
        try {
          inputCtx = new AudioCtx({ sampleRate: 16000 });
        } catch {
          inputCtx = new AudioCtx();
        }

        let outputCtx: AudioContext;
        try {
          outputCtx = new AudioCtx({ sampleRate: 24000 });
        } catch {
          outputCtx = new AudioCtx();
        }

        inputCtxRef.current = inputCtx;
        outputCtxRef.current = outputCtx;

        if (!micStream) {
          micStream = createSilentAudioStream(inputCtx);
          isMicMutedRef.current = true;
          setIsMicMuted(true);
          setErrorMsg(micUnavailableNotice);
        }

        if (cancelled) {
          micStream.getTracks().forEach((t) => t.stop());
          return;
        }
        micStreamRef.current = micStream;

        await inputCtx.resume().catch(() => {});
        await outputCtx.resume().catch(() => {});

        const outId = settingsRef.current.voice.audioOutputId;
        if (outId && outId !== 'default' && 'setSinkId' in outputCtx) {
          try {
            await (outputCtx as AudioContext & { setSinkId: (id: string) => Promise<void> }).setSinkId(outId);
          } catch {
            // fallback
          }
        }

        const compressor = outputCtx.createDynamicsCompressor();
        const gainNode = outputCtx.createGain();
        gainNode.gain.value = isSpeakerMutedRef.current ? 0 : settingsRef.current.voice.voiceVolume;
        gainNode.connect(compressor);
        compressor.connect(outputCtx.destination);
        gainNodeRef.current = gainNode;

        syncNativeAndroidOverlay('start', { status: 'connecting', isMuted: isMicMutedRef.current, durationSec: 0 });
        connectVoiceSocket(micStream, inputCtx);
      } catch (err) {
        if (!cancelled) {
          const isBnLang = settingsRef.current.general.language !== 'en';
          setErrorMsg(formatMediaDeviceError(err, 'mic', isBnLang));
          setStatus('error');
        }
      }
    })();

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleForegroundResume);
      window.removeEventListener('focus', handleForegroundResume);
      window.removeEventListener('pageshow', handleForegroundResume);
      window.removeEventListener('pointerdown', resumeAudioContexts);
      window.removeEventListener('online', handleForegroundResume);
      window.clearInterval(timer);
      window.clearInterval(waveAnim);
      flushUnsavedTurn();
      teardownAll();
    };
  }, [isOpen, user.id, user.name, appendTranscript, flushUnsavedTurn, stopQueuedPlayback, teardownAll]);

  // Re-attach stream elements cleanly when camera/screen-share or minimize state changes
  useEffect(() => {
    if (isCameraOn && !isMinimized && videoElemRef.current && videoStreamRef.current) {
      if (videoElemRef.current.srcObject !== videoStreamRef.current) {
        videoElemRef.current.srcObject = videoStreamRef.current;
      }
      videoElemRef.current.play().catch(() => {});
    }
  }, [isCameraOn, isMinimized]);

  useEffect(() => {
    if (
      isScreenSharing &&
      screenShareMode === 'display' &&
      !isMinimized &&
      screenVideoRef.current &&
      screenStreamRef.current
    ) {
      if (screenVideoRef.current.srcObject !== screenStreamRef.current) {
        screenVideoRef.current.srcObject = screenStreamRef.current;
      }
      screenVideoRef.current.play().catch(() => {});
    }
  }, [isScreenSharing, screenShareMode, isMinimized]);

  const handleExpandFromOrb = useCallback(() => {
    closeSystemPiP();
    onMinimizeChange(false);
  }, [closeSystemPiP, onMinimizeChange]);

  const handleMinimizeToMobileOrb = () => {
    const caps = getOverlayCapabilities();
    if (caps.hasNativeAndroidBridge && !caps.nativeOverlayPermitted) {
      requestNativeAndroidOverlayPermission();
    }
    syncNativeAndroidOverlay('start', {
      status: statusRef.current,
      isMuted: isMicMutedRef.current,
      durationSec,
    });
    onMinimizeChange(true);
    void tryActivateFloatingPiP();
  };

  // Pre-arm background Picture-in-Picture stream as soon as call is open so Home-button autoPiP & Minimize PiP activate instantaneously
  useEffect(() => {
    if (!isOpen) return;
    const vid = ensureBackgroundPiPRunner();
    if (vid && vid.paused) {
      vid.play().catch(() => {});
    }
  }, [isOpen, isMinimized, ensureBackgroundPiPRunner]);

  // Listen to browser visibilitychange so leaving the website triggers native overlay / PiP seamlessly
  useEffect(() => {
    if (!isOpen) return;
    const onVisChange = () => {
      if (document.hidden && !isMinimized) {
        syncNativeAndroidOverlay('update', {
          status: statusRef.current,
          isMuted: isMicMutedRef.current,
          durationSec,
        });
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, [isOpen, isMinimized, durationSec]);

  const sendVideoElementFrame = useCallback((videoEl: HTMLVideoElement | null, canvas: HTMLCanvasElement, force = false) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    if (!videoEl || videoEl.videoWidth === 0 || videoEl.videoHeight === 0) return;

    const targetW = Math.min(720, videoEl.videoWidth);
    const targetH = Math.max(1, Math.round((targetW / videoEl.videoWidth) * videoEl.videoHeight));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    const b64 = canvas.toDataURL('image/jpeg', 0.64).split(',')[1];
    if (!b64) return;

    const now = Date.now();
    const sig = `${b64.length}:${b64.slice(80, 120)}:${b64.slice(-40)}`;
    if (!force && lastScreenSigRef.current.sig === sig && now - lastScreenSigRef.current.sentAt < 1800) {
      return;
    }
    lastScreenSigRef.current = { sig, sentAt: now };
    wsRef.current.send(JSON.stringify({ type: 'video', data: b64 }));
  }, []);

  const startVideoFrames = (stream: MediaStream) => {
    videoStreamRef.current = stream;

    // Detached capture video ensures camera keeps streaming even when minimized or floating in PiP
    const capVid = document.createElement('video');
    capVid.muted = true;
    capVid.playsInline = true;
    capVid.srcObject = stream;
    captureVideoRef.current = capVid;

    if (videoElemRef.current) {
      videoElemRef.current.srcObject = stream;
      videoElemRef.current.play().catch(() => {});
    }

    const canvas = document.createElement('canvas');
    capVid.onloadeddata = () => {
      sendVideoElementFrame(capVid, canvas, true);
    };
    capVid.play().catch((err: unknown) => {
      if ((err as Error)?.name !== 'AbortError') {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to play video preview.');
      }
    });

    if (videoIntervalRef.current !== null) window.clearInterval(videoIntervalRef.current);
    videoIntervalRef.current = window.setInterval(() => {
      sendVideoElementFrame(captureVideoRef.current, canvas);
    }, 1000);
  };

  const openCameraWithFacing = async (facing: 'user' | 'environment') => {
    stopScreenShare();
    stopVideoStream();
    setErrorMsg('');
    try {
      const stream = await requestCameraStream(facing);
      setCameraFacing(facing);
      setIsCameraOn(true);
      startVideoFrames(stream);
    } catch (err) {
      setErrorMsg(formatMediaDeviceError(err, 'camera', isBn));
    }
  };

  const toggleCamera = async () => {
    if (isCameraOn) {
      stopVideoStream();
      return;
    }
    await openCameraWithFacing(cameraFacing);
  };

  const switchCamera = async () => {
    const nextFacing = cameraFacing === 'user' ? 'environment' : 'user';
    setCameraFacing(nextFacing);
    await openCameraWithFacing(nextFacing);
  };

  const startAppScreenCaptureFallback = () => {
    stopScreenShare();
    setScreenShareMode('app');
    setIsScreenSharing(true);
    requestNativeAndroidScreenShare(true);

    // Minimize into draggable floating orb + attempt system PiP so shared app screen is completely visible
    onMinimizeChange(true);
    void tryActivateFloatingPiP();

    const captureAppFrame = async (force = false) => {
      const rootEl = document.getElementById('root') || document.body;
      if (!rootEl) return;
      try {
        const dataUrl = await toJpeg(rootEl, {
          quality: 0.62,
          pixelRatio: 0.65,
          skipFonts: true,
          filter: (node) =>
            !(node instanceof HTMLElement && node.dataset && node.dataset.screenIgnore === 'true'),
        });
        setScreenPreviewUrl(dataUrl);
        const b64 = dataUrl.split(',')[1];
        if (b64 && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          const now = Date.now();
          const sig = `${b64.length}:${b64.slice(80, 120)}:${b64.slice(-40)}`;
          if (!force && lastScreenSigRef.current.sig === sig && now - lastScreenSigRef.current.sentAt < 1800) {
            return;
          }
          lastScreenSigRef.current = { sig, sentAt: now };
          wsRef.current.send(JSON.stringify({ type: 'video', data: b64 }));
        }
      } catch {
        // Skip single-frame capture failures gracefully
      }
    };

    window.setTimeout(() => void captureAppFrame(true), 60);
    screenIntervalRef.current = window.setInterval(() => {
      void captureAppFrame(false);
    }, 1000);
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      stopScreenShare();
      return;
    }
    stopVideoStream();
    setErrorMsg('');

    const navDevices = navigator.mediaDevices as MediaDevices & {
      getDisplayMedia?: (constraints?: MediaStreamConstraints) => Promise<MediaStream>;
    };

    if (typeof navDevices?.getDisplayMedia !== 'function') {
      startAppScreenCaptureFallback();
      return;
    }

    try {
      const stream = await navDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 24 } },
        audio: false,
      });
      requestNativeAndroidScreenShare(true);
      screenStreamRef.current = stream;
      setScreenShareMode('display');
      setIsScreenSharing(true);

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.onended = () => {
          stopScreenShare();
        };
      }

      // Detached offscreen capture video guarantees zero interruption when minimized or outside the app
      const capVid = document.createElement('video');
      capVid.muted = true;
      capVid.playsInline = true;
      capVid.srcObject = stream;
      captureScreenVideoRef.current = capVid;

      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = stream;
        screenVideoRef.current.play().catch(() => {});
      }

      const canvas = document.createElement('canvas');
      capVid.onloadeddata = () => {
        sendVideoElementFrame(capVid, canvas, true);
      };
      capVid.play().catch(() => {});

      screenIntervalRef.current = window.setInterval(() => {
        sendVideoElementFrame(captureScreenVideoRef.current, canvas);
      }, 1000);

      // Minimize to floating orb + PiP so user can switch to any app immediately while AI watches screen live
      onMinimizeChange(true);
      void tryActivateFloatingPiP();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const name = err instanceof Error ? err.name : '';
      const blockedByEnv =
        name === 'NotSupportedError' ||
        name === 'TypeError' ||
        /permissions policy|not a function|unsupported|disallowed/i.test(msg);

      if (blockedByEnv) {
        startAppScreenCaptureFallback();
        return;
      }
      if (name !== 'AbortError' && !/cancel|denied by user/i.test(msg)) {
        startAppScreenCaptureFallback();
      }
    }
  };

  const handlePickScreenshotForCall = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    try {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image load failed'));
        img.src = objUrl;
      });
      const canvas = document.createElement('canvas');
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(objUrl);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      const b64 = dataUrl.split(',')[1];
      setScreenPreviewUrl(dataUrl);
      setScreenShareMode('app');
      setIsScreenSharing(true);
      if (b64 && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'video', data: b64 }));
      }
    } catch {
      setErrorMsg(isBn ? 'স্ক্রিনশটটি পাঠানো যায়নি।' : 'Unable to send screenshot.');
    }
  };

  const handleSendTextInCall = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickText.trim() || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    stopQueuedPlayback();
    const trimmed = quickText.trim();
    wsRef.current.send(JSON.stringify({ type: 'text', text: trimmed }));
    appendTranscript('user', trimmed);
    setQuickText('');
  };

  const handleEndCall = () => {
    flushUnsavedTurn();
    teardownAll();
    onMinimizeChange(false);
    onClose();
  };

  // Draggable pointer handlers for the minimized pure round orb
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    movedRef.current = false;
    dragOffsetRef.current = {
      dx: e.clientX - orbPos.x,
      dy: e.clientY - orbPos.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const nextX = Math.min(Math.max(8, e.clientX - dragOffsetRef.current.dx), window.innerWidth - 96);
    const nextY = Math.min(Math.max(8, e.clientY - dragOffsetRef.current.dy), window.innerHeight - 96);
    if (Math.hypot(nextX - latestOrbPosRef.current.x, nextY - latestOrbPosRef.current.y) > 4) {
      movedRef.current = true;
      userDraggedOrbRef.current = true;
    }
    latestOrbPosRef.current = { x: nextX, y: nextY };
    setOrbPos(latestOrbPosRef.current);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (movedRef.current) {
      try {
        localStorage.setItem('mafia_orb_pos', JSON.stringify(latestOrbPosRef.current));
      } catch {
        // ignore storage limits
      }
    } else {
      handleExpandFromOrb();
    }
  };

  if (!isOpen) return null;

  const mins = String(Math.floor(durationSec / 60)).padStart(2, '0');
  const secs = String(durationSec % 60).padStart(2, '0');

  const statusText =
    status === 'connecting'
      ? isBn
        ? 'কল সংযোগ হচ্ছে...'
        : 'Connecting...'
      : status === 'listening'
        ? isMicMuted
          ? isBn
            ? 'মাইক্রোফোন মিউট'
            : 'Microphone Muted'
          : isBn
            ? 'শুনছি, বলুন'
            : 'Listening'
        : status === 'speaking'
          ? isBn
            ? 'Mafia AI কথা বলছে'
            : 'Mafia AI Speaking'
          : status === 'interrupted'
            ? isBn
              ? 'থামানো হয়েছে'
              : 'Interrupted'
            : status === 'error'
              ? isBn
                ? 'সংযোগে সমস্যা'
                : 'Connection Issue'
              : isBn
                ? 'কল শেষ হয়েছে'
                : 'Call Ended';

  const minOrbScale = 1 + Math.min(0.66, orbEnergy * 0.66);
  const fullOrbScale = isCameraOn || isScreenSharing ? 1 + Math.min(0.24, orbEnergy * 0.24) : orbPulseScale;

  return (
    <>
      {/* Hidden offscreen canvas & video powering Cross-App System Picture-in-Picture floating orb */}
      <canvas ref={pipCanvasRef} width={320} height={320} className="hidden" aria-hidden="true" />
      <video
        ref={pipVideoRef}
        muted
        playsInline
        autoPlay
        className="pointer-events-none fixed -left-[9999px] top-0 h-2 w-2 opacity-0"
        aria-hidden="true"
      />

      <input
        ref={screenshotInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handlePickScreenshotForCall(e)}
      />

      {isMinimized ? (
        /* MINIMIZED PURE DRAGGABLE ROUND ORB — NO EXTRA CONTROLS OR BUTTONS, SWELLS BIG WHEN SPEAKING */
        <div
          data-screen-ignore="true"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          style={{ left: orbPos.x, top: orbPos.y }}
          className="fixed z-50 flex touch-none items-center justify-center select-none"
        >
          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleExpandFromOrb();
              }
            }}
            style={{
              transform: `translate3d(0, ${orbBounceY.toFixed(1)}px, 0) scale(${minOrbScale.toFixed(3)})`,
              transition: 'transform 60ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            title={isBn ? 'ট্যাপ করে ফুল স্ক্রিনে ফিরুন' : 'Tap to return to full screen'}
            aria-label={isBn ? 'লাইভ কল বড় করুন' : 'Expand live call'}
            className="relative flex h-[88px] w-[88px] cursor-grab items-center justify-center rounded-full will-change-transform active:cursor-grabbing"
          >
            {/* Outer Smooth Plasma Aura Bloom — Zero Jagged Ticks */}
            <span
              className={`pointer-events-none absolute -inset-4 rounded-full blur-xl transition-all duration-200 ${
                status === 'speaking'
                  ? 'scale-115 bg-gradient-to-tr from-[#34D399]/80 via-[#10A37F]/60 to-[#38BDF8]/65 opacity-100'
                  : isMicMuted
                    ? 'scale-95 bg-gradient-to-tr from-red-500/30 via-rose-500/20 to-neutral-500/20 opacity-75'
                    : 'scale-105 bg-gradient-to-tr from-[#10A37F]/65 via-[#34D399]/45 to-[#38BDF8]/55 opacity-95'
              }`}
            />

            {/* Softly Breathing Smooth Outer Halo Ring */}
            <span
              style={{
                transform: `scale(${(1 + orbEnergy * 0.52).toFixed(3)})`,
                opacity: Math.min(0.88, 0.25 + orbEnergy * 0.65),
                transition: 'transform 70ms ease-out, opacity 70ms ease-out',
              }}
              className={`pointer-events-none absolute -inset-1 rounded-full border-2 ${
                status === 'speaking'
                  ? 'border-[#34D399]/80 shadow-[0_0_24px_rgba(52,211,153,0.65)]'
                  : isMicMuted
                    ? 'border-red-400/50'
                    : 'border-[#38BDF8]/65 shadow-[0_0_18px_rgba(56,189,248,0.45)]'
              }`}
            />

            {/* Smooth Continuous Rotating Luminous Conic Ring */}
            <span
              style={{
                background:
                  status === 'speaking'
                    ? 'conic-gradient(from 0deg, #34D399, #38BDF8, #A7F3D0, #10A37F, #34D399)'
                    : isMicMuted
                      ? 'conic-gradient(from 0deg, #F87171, #EF4444, #FCA5A5, #F87171)'
                      : 'conic-gradient(from 0deg, #10A37F, #38BDF8, #6EE7B7, #0EA5E9, #10A37F)',
              }}
              className={`pointer-events-none absolute inset-[3px] rounded-full opacity-95 ${
                status === 'speaking'
                  ? 'animate-[spin_3s_linear_infinite]'
                  : 'animate-[spin_7s_linear_infinite]'
              }`}
            />
            <span className="pointer-events-none absolute inset-[6.5px] rounded-full bg-[#090B0E]" />

            <BrandLogo
              size={68}
              className={`relative z-10 ring-1 ring-white/20 transition-shadow duration-150 ${
                status === 'speaking'
                  ? 'shadow-[0_0_32px_rgba(52,211,153,0.72),0_8px_24px_rgba(0,0,0,0.6)]'
                  : 'shadow-[0_0_24px_rgba(16,163,127,0.45),0_8px_22px_rgba(0,0,0,0.55)]'
              }`}
            />
          </div>
        </div>
      ) : (
        /* FULLSCREEN UNIQUE REALISTIC LIVE CALL UI */
        <div
          data-screen-ignore="true"
          className="fixed inset-0 z-50 flex flex-col bg-[#08090B] text-white"
        >
          {/* Top Call Header */}
          <header className="flex items-center justify-between border-b border-white/8 px-4 py-3.5 sm:px-6">
            <div className="flex items-center gap-3">
              <BrandLogo size={34} className="ring-1 ring-[#10A37F]/50" />
              <div>
                <div className="font-display text-sm font-semibold tracking-tight">
                  {isBn ? 'Mafia AI লাইভ কল' : 'Mafia AI Live Call'}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-neutral-400">
                  <span className={status === 'speaking' ? 'text-[#34D399]' : 'text-neutral-300'}>
                    {statusText}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{mins}:{secs}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleMinimizeToMobileOrb}
                className="inline-flex h-11 items-center gap-1.5 rounded-2xl border border-white/15 bg-white/8 px-3.5 text-xs font-semibold text-white transition hover:border-[#10A37F]/60 hover:bg-[#10A37F]/18 active:scale-95"
                title={isBn ? 'ছোট গোল আইকন করুন' : 'Minimize to round icon'}
              >
                <Minimize2 className="h-4 w-4 text-[#10A37F] icon-bold" />
                <span>{isBn ? 'ছোট করুন' : 'Minimize'}</span>
              </button>
            </div>
          </header>

          {/* Center Realistic Expanding Voice Orb + Live Camera / Screen Share Previews */}
          <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-3">
            {isCameraOn && (
              <div className="relative mb-4 w-full max-w-md overflow-hidden rounded-2xl border border-white/15 bg-black shadow-2xl">
                <video
                  ref={videoElemRef}
                  muted
                  playsInline
                  autoPlay
                  className={`aspect-video w-full object-cover ${cameraFacing === 'user' ? '-scale-x-100' : ''}`}
                />
                <div className="absolute top-2.5 right-2.5 left-2.5 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-black/70 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md">
                    <Camera className="h-3.5 w-3.5 text-[#34D399] icon-bold" />
                    <span>
                      {cameraFacing === 'user'
                        ? isBn
                          ? 'সামনের ক্যামেরা'
                          : 'Front Camera'
                        : isBn
                          ? 'পিছনের ক্যামেরা'
                          : 'Rear Camera'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void switchCamera()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-black/75 px-3 text-[11px] font-semibold text-white backdrop-blur-md transition hover:bg-black/90 active:scale-95"
                    aria-label={isBn ? 'ক্যামেরা পরিবর্তন করুন' : 'Switch camera'}
                  >
                    <SwitchCamera className="h-4 w-4 text-[#34D399] icon-bold" />
                    <span>{isBn ? 'ঘোরান' : 'Flip'}</span>
                  </button>
                </div>
              </div>
            )}

            {isScreenSharing && (
              <div className="relative mb-4 w-full max-w-md overflow-hidden rounded-2xl border border-[#10A37F]/35 bg-[#101216] shadow-2xl">
                {screenShareMode === 'display' ? (
                  <video
                    ref={screenVideoRef}
                    muted
                    playsInline
                    autoPlay
                    className="aspect-video w-full bg-black object-contain"
                  />
                ) : screenPreviewUrl ? (
                  <img
                    src={screenPreviewUrl}
                    alt={isBn ? 'শেয়ার করা স্ক্রিন' : 'Shared screen'}
                    className="aspect-video w-full bg-black object-contain"
                  />
                ) : (
                  <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 text-xs text-neutral-300">
                    <Monitor className="h-8 w-8 text-[#34D399] icon-bold" />
                    <span>{isBn ? 'স্ক্রিন শেয়ার প্রস্তুত হচ্ছে...' : 'Preparing screen capture...'}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-black/75 px-3 py-2 backdrop-blur-md">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#34D399]">
                    <MonitorUp className="h-4 w-4 icon-bold" />
                    <span>{isBn ? 'স্ক্রিন শেয়ার চলছে' : 'Screen Sharing'}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => screenshotInputRef.current?.click()}
                      className="inline-flex h-9 items-center gap-1 rounded-xl bg-white/12 px-2.5 text-[11px] font-semibold text-white transition hover:bg-white/22 active:scale-95"
                    >
                      <ImagePlus className="h-3.5 w-3.5 icon-bold" />
                      <span>{isBn ? 'স্ক্রিনশট' : 'Screenshot'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={stopScreenShare}
                      className="inline-flex h-9 items-center gap-1 rounded-xl bg-red-600/85 px-2.5 text-[11px] font-semibold text-white transition hover:bg-red-500 active:scale-95"
                    >
                      <MonitorOff className="h-3.5 w-3.5 icon-bold" />
                      <span>{isBn ? 'বন্ধ' : 'Stop'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Central Smooth Liquid-Glow Circular Voice Orb — Zero Jagged Dashes */}
            <div className="relative my-2 flex h-64 w-64 shrink-0 items-center justify-center">
              {/* Outer Soft Acoustic Halo */}
              <div
                style={{
                  transform: `scale(${(1 + orbEnergy * 0.62).toFixed(3)})`,
                  opacity: Math.min(0.75, 0.16 + orbEnergy * 0.62),
                  transition: 'transform 70ms ease-out, opacity 70ms ease-out',
                }}
                className={`pointer-events-none absolute h-48 w-48 rounded-full border-2 blur-[0.5px] ${
                  status === 'speaking' ? 'border-[#34D399]/65' : 'border-[#38BDF8]/45'
                }`}
              />
              <div
                style={{
                  transform: `scale(${(1 + orbEnergy * 0.4).toFixed(3)})`,
                  opacity: Math.min(0.9, 0.24 + orbEnergy * 0.66),
                  transition: 'transform 70ms ease-out, opacity 70ms ease-out',
                }}
                className={`pointer-events-none absolute h-40 w-40 rounded-full border-2 ${
                  status === 'speaking' ? 'border-[#6EE7B7]/60' : 'border-[#10A37F]/50'
                }`}
              />

              <div
                style={{
                  transform: `translate3d(0, ${(orbBounceY * 0.45).toFixed(1)}px, 0) scale(${fullOrbScale.toFixed(3)})`,
                  transition: 'transform 60ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="relative flex h-44 w-44 items-center justify-center will-change-transform"
              >
                {/* Volumetric Multi-Stop Smooth Radial Aura */}
                <div
                  className={`pointer-events-none absolute inset-0 rounded-full blur-2xl transition-all duration-150 ${
                    status === 'speaking'
                      ? 'bg-gradient-to-tr from-[#10A37F]/70 via-[#34D399]/45 to-[#38BDF8]/65 opacity-100'
                      : status === 'listening' && !isMicMuted
                        ? 'bg-gradient-to-tr from-[#10A37F]/45 via-[#34D399]/28 to-[#38BDF8]/40 opacity-95'
                        : 'bg-white/10 opacity-75'
                  }`}
                />

                {/* Smooth Liquid Rotating Conic Luminance Ring */}
                <div
                  style={{
                    background:
                      status === 'speaking'
                        ? 'conic-gradient(from 0deg, #34D399, #38BDF8, #A7F3D0, #0EA5E9, #10A37F, #34D399)'
                        : isMicMuted
                          ? 'conic-gradient(from 0deg, #F87171, #EF4444, #FCA5A5, #F87171)'
                          : 'conic-gradient(from 0deg, #10A37F, #38BDF8, #6EE7B7, #0EA5E9, #10A37F)',
                  }}
                  className={`pointer-events-none absolute inset-3 rounded-full opacity-95 shadow-[0_0_28px_rgba(16,163,127,0.45)] ${
                    status === 'speaking'
                      ? 'animate-[spin_3.5s_linear_infinite]'
                      : 'animate-[spin_9s_linear_infinite]'
                  }`}
                />
                <div className="pointer-events-none absolute inset-[16px] rounded-full bg-[#08090B]" />

                {/* Round AI Emblem Core */}
                <div
                  className={`relative flex h-34 w-34 items-center justify-center rounded-full border transition-all duration-150 ${
                    status === 'speaking'
                      ? 'border-[#34D399]/80 bg-[#10A37F]/20 shadow-[0_0_48px_rgba(52,211,153,0.58)]'
                      : 'border-white/15 bg-white/6 shadow-[0_0_32px_rgba(16,163,127,0.28)]'
                  }`}
                >
                  <BrandLogo size={102} className="ring-1 ring-white/25" />
                </div>
              </div>
            </div>

            {/* Live Equalizer Waveform */}
            <div className="mt-2 flex h-10 shrink-0 items-center justify-center gap-1" aria-hidden="true">
              {waveBars.map((h, i) => (
                <div
                  key={i}
                  className={`w-1 rounded-full transition-all duration-75 ${
                    status === 'speaking' ? 'bg-[#34D399]' : 'bg-white/75'
                  }`}
                  style={{ height: `${Math.round(h * 38)}px` }}
                />
              ))}
            </div>

            {errorMsg && (
              <div className="mt-3 max-w-md rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-2.5 text-center text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            {/* Live Transcript */}
            {settings.voice.liveTranscript && transcripts.length > 0 && (
              <div className="mt-3 max-h-32 w-full max-w-xl space-y-2 overflow-y-auto rounded-2xl border border-white/10 bg-white/5 p-3.5 text-xs">
                {transcripts.slice(-6).map((t) => (
                  <div key={t.id} className={t.role === 'user' ? 'text-neutral-300' : 'text-[#6EE7B7]'}>
                    <span className="font-semibold">
                      {t.role === 'user' ? (isBn ? 'আপনি: ' : 'You: ') : 'Mafia AI: '}
                    </span>
                    <span>{t.text}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Quick text cue during call */}
            <form onSubmit={handleSendTextInCall} className="mt-3 flex w-full max-w-md items-center gap-2">
              <input
                type="text"
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                placeholder={
                  isBn ? 'কলের মাঝে লিখে প্রশ্ন পাঠাতে পারেন...' : 'Send a text cue during call...'
                }
                className="min-h-[44px] flex-1 rounded-full border border-white/15 bg-white/8 px-4 py-2 text-xs text-white placeholder-neutral-400 outline-none focus:border-[#10A37F]"
              />
              <button
                type="submit"
                disabled={!quickText.trim()}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-40"
                aria-label={isBn ? 'পাঠান' : 'Send'}
              >
                <Send className="h-4.5 w-4.5 icon-bold" />
              </button>
            </form>
          </div>

          {/* Bottom Realistic Call Controls — All 5 Real Actions: Mic, Speaker, Camera, Screen Share, End Call */}
          <div className="border-t border-white/10 bg-[#0C0D10]/95 px-2.5 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-4">
            <div className="mx-auto grid max-w-xl grid-cols-5 items-start gap-1.5 sm:gap-4">
              <button
                type="button"
                onClick={() => setIsMicMuted((m) => !m)}
                className="flex min-h-[44px] flex-col items-center gap-1.5 active:scale-95"
                aria-label={isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
              >
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-full border-2 transition sm:h-13 sm:w-13 ${
                    isMicMuted
                      ? 'border-red-500/70 bg-red-500/22 text-red-200'
                      : 'border-white/25 bg-white/12 text-white hover:bg-white/22'
                  }`}
                >
                  <RealisticMicIcon
                    size={24}
                    muted={isMicMuted}
                    active={!isMicMuted && (status === 'listening' || status === 'speaking')}
                  />
                </span>
                <span className="text-[11px] font-medium whitespace-nowrap text-neutral-300">
                  {isMicMuted ? (isBn ? 'মিউট আছে' : 'Muted') : isBn ? 'মাইক' : 'Mic'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsSpeakerMuted((s) => !s)}
                className="flex min-h-[44px] flex-col items-center gap-1.5 active:scale-95"
                aria-label={isSpeakerMuted ? 'Unmute speaker' : 'Mute speaker'}
              >
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-full border-2 transition sm:h-13 sm:w-13 ${
                    isSpeakerMuted
                      ? 'border-amber-500/70 bg-amber-500/22 text-amber-200'
                      : 'border-white/25 bg-white/12 text-white hover:bg-white/22'
                  }`}
                >
                  {isSpeakerMuted ? <VolumeX className="h-5.5 w-5.5 icon-bold" /> : <Volume2 className="h-5.5 w-5.5 icon-bold" />}
                </span>
                <span className="text-[11px] font-medium whitespace-nowrap text-neutral-300">
                  {isSpeakerMuted ? (isBn ? 'সাউন্ড বন্ধ' : 'Off') : isBn ? 'স্পিকার' : 'Speaker'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void toggleCamera()}
                className="flex min-h-[44px] flex-col items-center gap-1.5 active:scale-95"
                aria-label="Toggle camera"
              >
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-full border-2 transition sm:h-13 sm:w-13 ${
                    isCameraOn
                      ? 'border-[#10A37F] bg-[#10A37F]/28 text-white shadow-[0_0_20px_rgba(16,163,127,0.4)]'
                      : 'border-white/25 bg-white/12 text-white hover:bg-white/22'
                  }`}
                >
                  {isCameraOn ? <VideoOff className="h-5.5 w-5.5 icon-bold" /> : <Video className="h-5.5 w-5.5 icon-bold" />}
                </span>
                <span className="text-[11px] font-medium whitespace-nowrap text-neutral-300">
                  {isBn ? 'ক্যামেরা' : 'Camera'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void toggleScreenShare()}
                className="flex min-h-[44px] flex-col items-center gap-1.5 active:scale-95"
                aria-label={isScreenSharing ? 'Stop screen share' : 'Share screen'}
              >
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-full border-2 transition sm:h-13 sm:w-13 ${
                    isScreenSharing
                      ? 'border-[#10A37F] bg-[#10A37F]/28 text-white shadow-[0_0_20px_rgba(16,163,127,0.4)]'
                      : 'border-white/25 bg-white/12 text-white hover:bg-white/22'
                  }`}
                >
                  {isScreenSharing ? (
                    <MonitorOff className="h-5.5 w-5.5 icon-bold" />
                  ) : (
                    <MonitorUp className="h-5.5 w-5.5 icon-bold" />
                  )}
                </span>
                <span className="text-[11px] font-medium whitespace-nowrap text-neutral-300">
                  {isScreenSharing ? (isBn ? 'বন্ধ করুন' : 'Stop Share') : isBn ? 'স্ক্রিন শেয়ার' : 'Screen'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleEndCall}
                className="flex min-h-[44px] flex-col items-center gap-1.5 active:scale-95"
                aria-label={isBn ? 'কল শেষ করুন' : 'End voice call'}
              >
                <span className="flex h-12 w-14 items-center justify-center rounded-full bg-red-600 text-white shadow-lg shadow-red-600/35 transition hover:bg-red-500 sm:h-13 sm:w-16">
                  <PhoneOff className="h-5.5 w-5.5 icon-bold" />
                </span>
                <span className="text-[11px] font-semibold whitespace-nowrap text-red-400">
                  {isBn ? 'কল শেষ' : 'End Call'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
