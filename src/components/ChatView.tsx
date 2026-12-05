import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Calculator,
  Check,
  ChevronDown,
  Code2,
  Copy,
  FileAudio,
  FileText,
  FileUp,
  ImagePlus,
  Loader2,
  Menu,
  Pencil,
  PenLine,
  PhoneCall,
  Plus,
  RefreshCw,
  Share2,
  Square,
  SquarePen,
  Table2,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import {
  apiFetch,
  downloadAuthedFile,
  formatUserTimestamp,
  getMemoryAuthToken,
  UnauthorizedError,
  uploadFile,
} from '../lib/api';
import { playSoftChime } from '../lib/audio';
import { formatRespectfulName } from '../lib/honorific';
import { formatMediaDeviceError, requestAudioInputStream } from '../lib/mediaDevices';
import {
  type AttachmentMeta,
  CHAT_MODELS,
  type ChatMessage,
  type Conversation,
  type PublicUser,
  type UserSettings,
} from '../types';
import { BrandLogo } from './BrandLogo';
import type { CallStatus } from './LiveVoiceModal';
import { MarkdownMessage } from './MarkdownMessage';
import { PWAInstallButton } from './PWAControls';
import { RealisticCallBadgeIcon, RealisticMicIcon } from './RealisticIcons';

interface ChatViewProps {
  user: PublicUser;
  settings: UserSettings;
  conversation: Conversation | null;
  messages: ChatMessage[];
  onMessagesChange: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  onConversationCreatedOrUpdated: (convId: string) => Promise<void>;
  onNewChat: () => void;
  onShareConversation: (convId: string) => Promise<void>;
  onUnauthorized?: () => void;
  onOpenMobileSidebar: () => void;
  onOpenLiveVoice: () => void;
  liveCallInfo?: {
    active: boolean;
    status: CallStatus;
    isMuted: boolean;
    durationSec: number;
  };
  isCallMinimized?: boolean;
  onExpandLiveCall?: () => void;
  onOpenBuilder?: () => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  user,
  settings,
  conversation,
  messages,
  onMessagesChange,
  onConversationCreatedOrUpdated,
  onNewChat,
  onShareConversation,
  onUnauthorized,
  onOpenMobileSidebar,
  onOpenLiveVoice,
  liveCallInfo,
  isCallMinimized,
  onExpandLiveCall,
  onOpenBuilder,
}) => {
  const [selectedModel, setSelectedModel] = useState(
    conversation?.model || settings.general.defaultModel || 'gemini-3.1-flash-lite'
  );
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [uploadMenuOpen, setUploadMenuOpen] = useState(false);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AttachmentMeta[]>([]);
  const [uploadingKind, setUploadingKind] = useState<'image' | 'video' | 'file' | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [dictationSeconds, setDictationSeconds] = useState(0);
  const [dictationBars, setDictationBars] = useState<number[]>([0.2, 0.35, 0.5, 0.7, 0.5, 0.35, 0.2]);
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadMenuWrapRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const dictationAudioCtxRef = useRef<AudioContext | null>(null);
  const dictationRafRef = useRef<number | null>(null);
  const dictationStreamRef = useRef<MediaStream | null>(null);
  const dictationCancelledRef = useRef(false);
  const dictationStartedAtRef = useRef(0);
  const dictationPeakRef = useRef(0);
  const dictationSpeechFramesRef = useRef(0);
  const speechRecRef = useRef<{ stop: () => void; abort: () => void } | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);

  const isBn = settings.general.language !== 'en';
  const uploading = uploadingKind !== null;

  useEffect(() => {
    setSelectedModel(conversation?.model || settings.general.defaultModel || 'gemini-3.1-flash-lite');
  }, [conversation?.id, conversation?.model, settings.general.defaultModel]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isStreaming]);

  useEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = 'auto';
    textareaRef.current.style.height = `${Math.min(200, textareaRef.current.scrollHeight)}px`;
  }, [input]);

  useEffect(() => {
    if (!uploadMenuOpen) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (uploadMenuWrapRef.current && !uploadMenuWrapRef.current.contains(e.target as Node)) {
        setUploadMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, [uploadMenuOpen]);

  useEffect(() => {
    if (!isRecordingVoice) {
      setDictationSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setDictationSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecordingVoice]);

  useEffect(() => {
    return () => {
      if (ttsAudioRef.current) {
        ttsAudioRef.current.pause();
        ttsAudioRef.current = null;
      }
      if (dictationRafRef.current !== null) {
        cancelAnimationFrame(dictationRafRef.current);
      }
      if (dictationAudioCtxRef.current) {
        dictationAudioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const handleAttachFiles = async (
    fileList: FileList | null,
    forcedKind?: 'image' | 'video' | 'file'
  ) => {
    if (!fileList || fileList.length === 0) return;
    setUploadMenuOpen(false);
    setUploadingKind(forcedKind || 'file');
    setErrorMsg('');
    try {
      const uploaded: AttachmentMeta[] = [];
      for (const file of Array.from(fileList)) {
        const res = await uploadFile(file);
        const kind: AttachmentMeta['kind'] = res.mimeType.startsWith('image/')
          ? 'image'
          : res.mimeType.startsWith('video/')
            ? 'video'
            : res.mimeType.startsWith('audio/')
              ? 'audio'
              : 'document';
        uploaded.push({
          id: res.id,
          name: res.name,
          mimeType: res.mimeType,
          sizeBytes: res.sizeBytes,
          url: res.url,
          kind,
        });
      }
      setAttachments((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBn
            ? 'ফাইল আপলোড করা যায়নি।'
            : 'File upload failed.'
      );
    } finally {
      setUploadingKind(null);
    }
  };

  const runStreamRequest = async (payload: {
    conversationId?: string;
    prompt?: string;
    attachments?: AttachmentMeta[];
    editMessageId?: string;
    regenerateFromMessageId?: string;
  }) => {
    setErrorMsg('');
    setIsStreaming(true);

    const tempAssistantId = `streaming-${Date.now()}`;
    const controller = new AbortController();
    abortRef.current = controller;

    let activeConvId = payload.conversationId || '';
    let accumulated = '';

    onMessagesChange((prev) => [
      ...prev,
      {
        id: tempAssistantId,
        conversationId: activeConvId,
        role: 'assistant',
        content: '',
        attachments: [],
        model: selectedModel,
        createdAt: new Date().toISOString(),
      },
    ]);

    try {
      const headers = new Headers({
        'Content-Type': 'application/json',
        'X-Requested-With': 'SWEETEX',
      });
      const token = getMemoryAuthToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }

      const executeStreamOnce = async () => {
        const res = await fetch('/api/chat/stream', {
          method: 'POST',
          headers,
          credentials: 'include',
          signal: controller.signal,
          body: JSON.stringify({
            ...payload,
            model: selectedModel,
          }),
        });

        if (res.status === 401) {
          onUnauthorized?.();
          throw new UnauthorizedError('Session expired. Please sign in again.');
        }

        if (!res.ok || !res.body) {
          const errText = await res.text();
          let errMessage = `Request failed (${res.status})`;
          try {
            errMessage = JSON.parse(errText).error || errMessage;
          } catch {
            // ignore
          }
          throw new Error(errMessage);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let currentEvent = 'message';
        let receivedDone = false;

        const processLine = (rawLine: string) => {
          const line = rawLine.trimEnd();
          if (!line) {
            currentEvent = 'message';
            return;
          }
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const rawJson = line.slice(5).trim();
            if (!rawJson) return;
            const parsed = JSON.parse(rawJson) as Record<string, unknown>;

            if (currentEvent === 'meta' && typeof parsed.conversationId === 'string') {
              activeConvId = parsed.conversationId;
            } else if (currentEvent === 'chunk' && typeof parsed.text === 'string') {
              accumulated += parsed.text;
              onMessagesChange((prev) =>
                prev.map((m) =>
                  m.id === tempAssistantId
                    ? { ...m, conversationId: activeConvId, content: accumulated }
                    : m
                )
              );
            } else if (currentEvent === 'error' && typeof parsed.error === 'string') {
              throw new Error(parsed.error);
            } else if (currentEvent === 'done') {
              receivedDone = true;
              const finalId =
                typeof parsed.messageId === 'string' ? parsed.messageId : tempAssistantId;
              const finalContent =
                typeof parsed.content === 'string' && parsed.content ? parsed.content : accumulated;
              accumulated = finalContent;
              onMessagesChange((prev) =>
                prev.map((m) =>
                  m.id === tempAssistantId
                    ? { ...m, id: finalId, conversationId: activeConvId, content: finalContent }
                    : m
                )
              );
            }
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            buffer += decoder.decode();
            if (buffer.trim()) {
              for (const tailLine of buffer.split('\n')) {
                processLine(tailLine);
              }
            }
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const rawLine of lines) {
            processLine(rawLine);
          }
        }

        if (!receivedDone && !accumulated.trim()) {
          throw new Error('Empty AI stream finished unexpectedly.');
        }
      };

      try {
        await executeStreamOnce();
      } catch (firstErr) {
        if (
          (firstErr as Error)?.name === 'AbortError' ||
          firstErr instanceof UnauthorizedError ||
          accumulated.trim().length > 0
        ) {
          throw firstErr;
        }
        await new Promise((r) => setTimeout(r, 250));
        await executeStreamOnce();
      }

      if (settings.notifications.soundEffects) {
        playSoftChime();
      }
      if (
        settings.notifications.desktopAlerts &&
        document.hidden &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        new Notification('Mafia AI', {
          body: isBn ? 'আপনার উত্তর তৈরি হয়েছে।' : 'Your response is ready.',
        });
      }
      if (activeConvId) {
        await onConversationCreatedOrUpdated(activeConvId);
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        if (activeConvId) {
          await onConversationCreatedOrUpdated(activeConvId);
        }
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to generate response.');
        onMessagesChange((prev) => prev.filter((m) => m.id !== tempAssistantId || m.content.trim()));
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
    }
  };

  const handleSend = async (overridePrompt?: string) => {
    if (isStreaming) return;
    const text = (overridePrompt ?? input).trim();
    if (!text && attachments.length === 0) return;

    const currentAttachments = [...attachments];
    if (!overridePrompt) {
      setInput('');
      setAttachments([]);
    }

    const optimisticUserMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      conversationId: conversation?.id || '',
      role: 'user',
      content: text,
      attachments: currentAttachments,
      model: null,
      createdAt: new Date().toISOString(),
    };

    onMessagesChange((prev) => [...prev, optimisticUserMsg]);

    await runStreamRequest({
      conversationId: conversation?.id,
      prompt: text,
      attachments: currentAttachments,
    });
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
  };

  const handleRegenerate = async (msg: ChatMessage) => {
    if (isStreaming || !conversation) return;
    const idx = messages.findIndex((m) => m.id === msg.id);
    if (idx === -1) return;
    onMessagesChange((prev) => prev.slice(0, idx));
    await runStreamRequest({
      conversationId: conversation.id,
      regenerateFromMessageId: msg.id,
    });
  };

  const handleCommitEdit = async (msg: ChatMessage) => {
    if (isStreaming || !conversation || !editingContent.trim()) return;
    const newText = editingContent.trim();
    const idx = messages.findIndex((m) => m.id === msg.id);
    if (idx === -1) return;

    setEditingMsgId(null);
    onMessagesChange((prev) =>
      prev.slice(0, idx + 1).map((m) => (m.id === msg.id ? { ...m, content: newText } : m))
    );

    await runStreamRequest({
      conversationId: conversation.id,
      prompt: newText,
      editMessageId: msg.id,
    });
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleSpeakMessage = async (msg: ChatMessage) => {
    if (playingMsgId === msg.id && ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
      setPlayingMsgId(null);
      return;
    }

    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
    }

    setPlayingMsgId(msg.id);
    try {
      const res = await apiFetch<{ audioBase64: string; mimeType: string }>('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify({
          text: msg.content,
          voiceName: settings.voice.voiceName,
        }),
      });
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      audio.playbackRate = settings.voice.speechSpeed || 1;
      audio.volume = settings.voice.voiceVolume ?? 0.9;
      ttsAudioRef.current = audio;
      audio.onended = () => {
        setPlayingMsgId(null);
        ttsAudioRef.current = null;
      };
      await audio.play();
    } catch (err) {
      setPlayingMsgId(null);
      if ((err as Error)?.name !== 'AbortError') {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to play voice output.');
      }
    }
  };

  const stopDictationVisualizer = () => {
    if (dictationRafRef.current !== null) {
      cancelAnimationFrame(dictationRafRef.current);
      dictationRafRef.current = null;
    }
    if (dictationAudioCtxRef.current) {
      dictationAudioCtxRef.current.close().catch(() => {});
      dictationAudioCtxRef.current = null;
    }
  };

  const cancelVoiceDictation = () => {
    dictationCancelledRef.current = true;
    if (speechRecRef.current) {
      try {
        speechRecRef.current.abort();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingVoice(false);
    stopDictationVisualizer();
  };

  const toggleVoiceDictation = async () => {
    if (isRecordingVoice && speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
      setIsRecordingVoice(false);
      return;
    }
    if (isRecordingVoice && mediaRecorderRef.current) {
      dictationCancelledRef.current = false;
      mediaRecorderRef.current.stop();
      setIsRecordingVoice(false);
      stopDictationVisualizer();
      return;
    }

    setErrorMsg('');
    try {
      const stream = await requestAudioInputStream(settings.voice.microphoneId);
      dictationStreamRef.current = stream;
      dictationCancelledRef.current = false;
      dictationStartedAtRef.current = performance.now();
      dictationPeakRef.current = 0;
      dictationSpeechFramesRef.current = 0;

      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      // Live audio analyser for unique voice typing bars + real-speech energy gate
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        dictationAudioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const freqData = new Uint8Array(analyser.frequencyBinCount);
        const timeData = new Uint8Array(analyser.fftSize);

        const tickBars = () => {
          analyser.getByteFrequencyData(freqData);
          analyser.getByteTimeDomainData(timeData);
          let sumSq = 0;
          for (let i = 0; i < timeData.length; i++) {
            const norm = (timeData[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const frameRms = Math.sqrt(sumSq / timeData.length);
          if (frameRms > dictationPeakRef.current) {
            dictationPeakRef.current = frameRms;
          }
          if (frameRms >= 0.006) {
            dictationSpeechFramesRef.current += 1;
          }

          const bars = [0, 1, 2, 3, 4, 5, 6].map((i) => {
            const val = freqData[(i * 2) % freqData.length] / 255;
            return Math.max(0.18, Math.min(1, val * 1.45));
          });
          setDictationBars(bars);
          dictationRafRef.current = requestAnimationFrame(tickBars);
        };
        tickBars();
      } catch {
        // fallback if AudioContext restricted
        dictationSpeechFramesRef.current = 5;
        dictationPeakRef.current = 0.05;
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stopDictationVisualizer();
        stream.getTracks().forEach((t) => t.stop());
        dictationStreamRef.current = null;

        if (dictationCancelledRef.current) {
          audioChunksRef.current = [];
          return;
        }

        const durationMs = performance.now() - dictationStartedAtRef.current;
        const hadRealSpeech =
          dictationSpeechFramesRef.current >= 2 || dictationPeakRef.current >= 0.009;
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });

        // Ignore ultra-short accidental taps or pure room silence so phantom text is never generated
        if (blob.size < 300 || durationMs < 350 || !hadRealSpeech) {
          setErrorMsg(
            isBn
              ? 'কোনো স্পষ্ট কথা শোনা যায়নি। মাইকের কাছে স্পষ্ট করে আবার বলুন।'
              : 'No clear speech detected. Please speak clearly and try again.'
          );
          return;
        }

        setIsTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const result = String(reader.result || '');
              resolve(result.split(',')[1] || '');
            };
            reader.onerror = () => reject(new Error('Failed to read audio recording.'));
            reader.readAsDataURL(blob);
          });

          const res = await apiFetch<{ text: string }>('/api/ai/transcribe', {
            method: 'POST',
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: blob.type || 'audio/webm',
              language: settings.voice.speechLanguage,
            }),
          });
          const clean = (res.text || '').trim();
          if (clean) {
            setInput((prev) => (prev ? `${prev} ${clean}` : clean));
            textareaRef.current?.focus();
          } else {
            setErrorMsg(
              isBn
                ? 'কোনো স্পষ্ট কথা বোঝা যায়নি — দয়া করে আবার বলুন।'
                : 'No clear speech detected — please try again.'
            );
          }
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Voice transcription failed.');
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecordingVoice(true);
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      const SpeechRecCtor =
        (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
          .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

      if (
        (errName === 'NotFoundError' || errName === 'DevicesNotFoundError' || errName === 'OverconstrainedError') &&
        SpeechRecCtor
      ) {
        try {
          const rec = new SpeechRecCtor() as {
            lang: string;
            interimResults: boolean;
            continuous: boolean;
            onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
            onerror: ((ev: { error?: string }) => void) | null;
            onend: (() => void) | null;
            start: () => void;
            stop: () => void;
            abort: () => void;
          };
          rec.lang = settings.voice.speechLanguage === 'en' ? 'en-US' : 'bn-BD';
          rec.interimResults = false;
          rec.continuous = true;
          rec.onresult = (ev) => {
            let chunk = '';
            for (let i = 0; i < ev.results.length; i++) {
              chunk += (ev.results[i]?.[0]?.transcript || '') + ' ';
            }
            const clean = chunk.trim();
            if (clean) {
              setInput((prev) => (prev ? `${prev} ${clean}` : clean));
              textareaRef.current?.focus();
            }
          };
          rec.onerror = (ev) => {
            speechRecRef.current = null;
            setIsRecordingVoice(false);
            if (ev.error === 'not-allowed') {
              setErrorMsg(isBn ? 'মাইক্রোফোন ব্যবহারের অনুমতি দিন।' : 'Microphone permission was denied.');
            } else {
              setErrorMsg(formatMediaDeviceError(err, 'mic', isBn));
            }
          };
          rec.onend = () => {
            speechRecRef.current = null;
            setIsRecordingVoice(false);
          };
          speechRecRef.current = rec;
          rec.start();
          setIsRecordingVoice(true);
          return;
        } catch {
          // fall through to formatted error message
        }
      }
      setErrorMsg(formatMediaDeviceError(err, 'mic', isBn));
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const starterPrompts = isBn
    ? [
        {
          icon: PenLine,
          title: 'বাংলায় সহজ লেখা ও পরামর্শ',
          prompt: 'বাংলাদেশের যেকোনো ছোট ব্যবসার জন্য একটি আকর্ষণীয় ফেসবুক পেজ পরিচিতি লিখে দিন।',
        },
        {
          icon: Code2,
          title: 'কোড ও টেকনিক্যাল সমাধান',
          prompt: 'TypeScript-এ একটি পরিষ্কার rate-limiter middleware লিখে দিন।',
        },
        {
          icon: Calculator,
          title: 'গণিত ও পড়াশোনা',
          prompt: 'Bayes theorem সহজ বাংলা উদাহরণসহ ধাপে ধাপে বুঝিয়ে দিন।',
        },
        {
          icon: Table2,
          title: 'তথ্য তুলনা টেবিল',
          prompt: 'SQL ও NoSQL ডাটাবেসের মধ্যে মূল পার্থক্যগুলো একটি পরিষ্কার টেবিলে দেখান।',
        },
      ]
    : [
        {
          icon: PenLine,
          title: 'Write & Communicate Clearly',
          prompt: 'Draft a clear, natural product update announcement in both English and Bengali.',
        },
        {
          icon: Code2,
          title: 'Debug & Architect Code',
          prompt: 'Design a clean retry-with-backoff fetch helper in TypeScript with full types.',
        },
        {
          icon: Calculator,
          title: 'Explain Math & Science',
          prompt: 'Explain Fourier transforms intuitively with key formulas in LaTeX.',
        },
        {
          icon: Table2,
          title: 'Compare in a Table',
          prompt: 'Compare PostgreSQL, SQLite, and Redis in a concise engineering comparison table.',
        },
      ];

  const currentModelObj = CHAT_MODELS.find((m) => m.id === selectedModel) || CHAT_MODELS[0];
  const compact = settings.chat.messageDensity === 'compact';

  return (
    <div
      className="flex h-full w-full max-w-full min-w-0 flex-1 flex-col overflow-x-hidden bg-white text-[#0D0D0D] dark:bg-[#212121] dark:text-[#ECECEC]"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void handleAttachFiles(e.dataTransfer.files);
      }}
    >
      {/* Top Chat Header */}
      <header className="sticky top-0 z-20 flex h-14 w-full max-w-full shrink-0 items-center justify-between border-b border-black/8 bg-white/95 px-2.5 backdrop-blur-md sm:px-5 dark:border-white/10 dark:bg-[#212121]/95">
        <div className="flex items-center gap-1.5 min-w-0 sm:gap-2">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-black/[0.04] text-neutral-800 transition hover:bg-black/8 active:scale-95 md:hidden dark:bg-white/[0.06] dark:text-neutral-100 dark:hover:bg-white/12"
            aria-label={isBn ? 'মেনু খুলুন' : 'Open menu'}
          >
            <Menu className="h-5.5 w-5.5 icon-bold" />
          </button>

          <div className="relative min-w-0">
            <button
              type="button"
              onClick={() => setModelMenuOpen((o) => !o)}
              className="flex min-h-[42px] items-center gap-1.5 rounded-2xl px-2.5 py-1.5 text-sm font-bold transition hover:bg-black/5 active:scale-[0.98] dark:hover:bg-white/8"
            >
              <span className="truncate max-w-[165px] sm:max-w-none">
                {isBn ? currentModelObj.label : currentModelObj.labelEn}
              </span>
              <ChevronDown className="h-4.5 w-4.5 shrink-0 text-neutral-500 icon-bold" />
            </button>

            {modelMenuOpen && (
              <div
                className="absolute left-0 top-12 z-30 w-72 rounded-2xl border border-black/10 bg-white p-1.5 shadow-xl dark:border-white/12 dark:bg-[#2A2A2A]"
                onMouseLeave={() => setModelMenuOpen(false)}
              >
                {CHAT_MODELS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelectedModel(m.id);
                      setModelMenuOpen(false);
                    }}
                    className={`flex min-h-[46px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                      selectedModel === m.id
                        ? 'bg-black/6 font-semibold dark:bg-white/10'
                        : 'hover:bg-black/4 dark:hover:bg-white/6'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold">{isBn ? m.label : m.labelEn}</div>
                      <div className="text-[11px] text-neutral-400">
                        {isBn ? m.subtitleBn : m.subtitleEn}
                      </div>
                    </div>
                    {selectedModel === m.id && <Check className="h-4.5 w-4.5 text-[#10A37F] icon-bold" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onOpenBuilder && (
            <button
              type="button"
              onClick={onOpenBuilder}
              className="hidden sm:inline-flex h-10 items-center gap-1.5 rounded-2xl border border-[#10A37F]/35 bg-[#10A37F]/10 px-3 text-xs font-bold text-[#0B7A5E] whitespace-nowrap shrink-0 transition hover:bg-[#10A37F]/18 active:scale-95 dark:text-[#34D399]"
              title={isBn ? 'AI Website & App Developer খুলুন' : 'Open AI Website & App Developer'}
            >
              <Code2 className="h-4 w-4 icon-bold" />
              <span>{isBn ? 'অ্যাপ বিল্ডার' : 'App Builder'}</span>
            </button>
          )}
          <PWAInstallButton isBn={isBn} compact />
          {conversation && (
            <button
              type="button"
              onClick={() => void onShareConversation(conversation.id)}
              className="inline-flex h-10 items-center gap-1.5 rounded-2xl border border-black/12 bg-black/[0.03] px-2.5 sm:px-3 text-xs font-semibold whitespace-nowrap shrink-0 transition hover:bg-black/6 active:scale-95 dark:border-white/14 dark:bg-white/[0.05] dark:hover:bg-white/10"
              title={isBn ? 'চ্যাট শেয়ার করুন' : 'Share conversation'}
            >
              <Share2 className="h-4 w-4 icon-bold" />
              <span className="hidden sm:inline">{isBn ? 'শেয়ার' : 'Share'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onNewChat}
            className="flex h-10 w-10 items-center justify-center rounded-2xl bg-black/[0.04] text-neutral-800 transition hover:bg-black/8 active:scale-95 md:hidden dark:bg-white/[0.06] dark:text-neutral-100 dark:hover:bg-white/12"
            title={isBn ? 'নতুন চ্যাট' : 'New chat'}
            aria-label={isBn ? 'নতুন চ্যাট' : 'New chat'}
          >
            <SquarePen className="h-5 w-5 icon-bold" />
          </button>
        </div>
      </header>

      {/* Main Message Thread */}
      <div className="w-full max-w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain scroll-smooth px-2.5 sm:px-6">
        {messages.length === 0 ? (
          <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center py-8 text-center">
            <div className="mb-4 rounded-full p-1 ring-2 ring-[#10A37F]/35 shadow-[0_8px_28px_rgba(16,163,127,0.14)]">
              <BrandLogo size={60} />
            </div>
            <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
              {isBn
                ? `কেমন আছেন, ${formatRespectfulName(user.name, settings, true)}?`
                : `What can I solve for you, ${formatRespectfulName(user.name, settings, false)}?`}
            </h1>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-neutral-500 dark:text-neutral-400">
              {isBn
                ? 'বাংলাদেশি ও আন্তর্জাতিক ব্যবহারকারীদের জন্য দ্রুত ও সহজ সমাধান — লিখুন, ছবি বা ভিডিও দিন, অথবা সরাসরি লাইভ কলে কথা বলুন।'
                : 'Fast, clear answers in English and Bengali — ask a question, upload images, videos, or files, or start a live call.'}
            </p>

            <div className="mt-7 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
              {starterPrompts.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => void handleSend(item.prompt)}
                    className="group flex items-start gap-3 rounded-2xl border border-black/10 bg-[#FAFAFA] p-3.5 text-left transition hover:border-black/20 hover:bg-[#F4F4F4] dark:border-white/10 dark:bg-[#262626] dark:hover:border-white/20 dark:hover:bg-[#2D2D2D]"
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black/5 text-[#10A37F] dark:bg-white/8">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#0D0D0D] dark:text-white">
                        {item.title}
                      </div>
                      <div className="mt-1 line-clamp-2 text-xs text-neutral-500 dark:text-neutral-400">
                        {item.prompt}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className={`mx-auto w-full max-w-3xl min-w-0 py-6 ${compact ? 'space-y-4' : 'space-y-6'}`}>
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isEditing = editingMsgId === msg.id;

              if (isUser) {
                return (
                  <div key={msg.id} className="group flex w-full min-w-0 flex-col items-end">
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="mb-2 flex max-w-full flex-wrap justify-end gap-2">
                        {msg.attachments.map((att) =>
                          att.kind === 'image' ? (
                            <img
                              key={att.id}
                              src={att.url}
                              alt={att.name}
                              referrerPolicy="no-referrer"
                              className="max-h-56 max-w-full rounded-2xl border border-black/10 object-cover sm:max-w-xs dark:border-white/10"
                            />
                          ) : att.kind === 'video' ? (
                            <video
                              key={att.id}
                              src={att.url}
                              controls
                              playsInline
                              className="max-h-60 max-w-full rounded-2xl border border-black/10 bg-black object-contain sm:max-w-xs dark:border-white/10"
                            />
                          ) : (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() =>
                                void downloadAuthedFile(`${att.url}?download=1`, att.name).catch((err) =>
                                  setErrorMsg(err instanceof Error ? err.message : 'Download failed.')
                                )
                              }
                              className="flex max-w-full items-center gap-2 rounded-xl border border-black/10 bg-[#F4F4F4] px-3 py-2 text-xs hover:bg-black/5 dark:border-white/10 dark:bg-[#2F2F2F] dark:hover:bg-white/10"
                            >
                              {att.kind === 'audio' ? (
                                <FileAudio className="h-4 w-4 shrink-0 text-[#10A37F]" />
                              ) : (
                                <FileText className="h-4 w-4 shrink-0 text-neutral-500" />
                              )}
                              <span className="max-w-[160px] truncate">{att.name}</span>
                            </button>
                          )
                        )}
                      </div>
                    )}

                    {isEditing ? (
                      <div className="w-full max-w-xl rounded-2xl border border-black/15 bg-[#F4F4F4] p-3 dark:border-white/15 dark:bg-[#2F2F2F]">
                        <textarea
                          value={editingContent}
                          onChange={(e) => setEditingContent(e.target.value)}
                          rows={3}
                          className="w-full resize-none bg-transparent text-sm outline-none"
                        />
                        <div className="mt-2 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/8"
                          >
                            {isBn ? 'বাতিল' : 'Cancel'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCommitEdit(msg)}
                            className="rounded-lg bg-[#0D0D0D] px-3 py-1.5 text-xs font-medium text-white dark:bg-[#ECECEC] dark:text-[#0D0D0D]"
                          >
                            {isBn ? 'সেভ ও পাঠান' : 'Save & Submit'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex max-w-[90%] min-w-0 items-start gap-1.5 sm:max-w-[80%] sm:gap-2">
                        {conversation && !isStreaming && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditingContent(msg.content);
                            }}
                            className="mt-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-neutral-400 opacity-75 transition hover:bg-black/5 hover:text-neutral-700 sm:h-8 sm:w-8 sm:opacity-0 sm:group-hover:opacity-100 dark:hover:bg-white/8 dark:hover:text-white"
                            title={isBn ? 'মেসেজ এডিট করুন' : 'Edit message'}
                            aria-label="Edit message"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <div className="min-w-0 max-w-full break-words [overflow-wrap:anywhere] rounded-3xl bg-[#F4F4F4] px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap sm:px-4.5 dark:bg-[#2F2F2F]">
                          {msg.content}
                        </div>
                      </div>
                    )}

                    {settings.appearance.showTimestamps && (
                      <span className="mt-1 px-2 text-[11px] text-neutral-400 tabular-nums">
                        {formatUserTimestamp(msg.createdAt, settings)}
                      </span>
                    )}
                  </div>
                );
              }

              return (
                <div key={msg.id} className="group flex w-full min-w-0 max-w-full items-start gap-2.5 sm:gap-3.5">
                  {settings.appearance.showAvatars && (
                    <div className="mt-0.5 shrink-0">
                      <BrandLogo size={26} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 overflow-hidden">
                    {msg.content ? (
                      <MarkdownMessage
                        content={msg.content}
                        showCodeLineNumbers={settings.chat.showCodeLineNumbers}
                      />
                    ) : (
                      <div className="flex items-center gap-2 py-2 text-sm text-neutral-400">
                        <Loader2 className="h-4 w-4 animate-spin text-[#10A37F]" />
                        <span>{isBn ? 'দ্রুত উত্তর লেখা হচ্ছে...' : 'Writing reply...'}</span>
                      </div>
                    )}

                    {msg.content && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-neutral-500 dark:text-neutral-400">
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.content)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition hover:bg-black/6 hover:text-neutral-900 active:scale-95 dark:hover:bg-white/10 dark:hover:text-white"
                          title={isBn ? 'কপি করুন' : 'Copy response'}
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-4 w-4 text-[#10A37F] icon-bold" />
                          ) : (
                            <Copy className="h-4 w-4 icon-bold" />
                          )}
                          <span>
                            {copiedId === msg.id ? (isBn ? 'কপি হয়েছে' : 'Copied') : isBn ? 'কপি' : 'Copy'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleSpeakMessage(msg)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition hover:bg-black/6 hover:text-neutral-900 active:scale-95 dark:hover:bg-white/10 dark:hover:text-white"
                          title={isBn ? 'শুনে নিন' : 'Read aloud'}
                        >
                          <Volume2
                            className={`h-4 w-4 icon-bold ${playingMsgId === msg.id ? 'text-[#10A37F]' : ''}`}
                          />
                          <span>
                            {playingMsgId === msg.id ? (isBn ? 'থামুন' : 'Stop') : isBn ? 'শুনুন' : 'Listen'}
                          </span>
                        </button>

                        {conversation && !isStreaming && (
                          <button
                            type="button"
                            onClick={() => void handleRegenerate(msg)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition hover:bg-black/6 hover:text-neutral-900 active:scale-95 dark:hover:bg-white/10 dark:hover:text-white"
                            title={isBn ? 'আবার উত্তর দিন' : 'Regenerate response'}
                          >
                            <RefreshCw className="h-4 w-4 icon-bold" />
                            <span>{isBn ? 'আবার লিখুন' : 'Regenerate'}</span>
                          </button>
                        )}

                        {msg.model?.startsWith('gemini-3.8-live') && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-[#10A37F]/10 px-2 py-0.5 text-[11px] font-medium text-[#10A37F]">
                            <PhoneCall className="h-3 w-3" />
                            <span>{isBn ? 'লাইভ ভয়েস' : 'Live Voice'}</span>
                          </span>
                        )}

                        {settings.appearance.showTimestamps && (
                          <span className="ml-auto text-[11px] tabular-nums">
                            {formatUserTimestamp(msg.createdAt, settings)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Bottom Realistic Typing & Action Composer */}
      <div className="w-full max-w-full min-w-0 shrink-0 overflow-x-hidden px-2.5 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
        <div className="mx-auto w-full max-w-3xl min-w-0">
          {errorMsg && (
            <div
              role="alert"
              className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300"
            >
              <span className="min-w-0 break-words">{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg('')} aria-label="Dismiss error" className="shrink-0">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="w-full max-w-full min-w-0 rounded-[24px] border border-black/10 bg-[#F7F7F8] px-2.5 py-2 shadow-[0_6px_26px_rgba(0,0,0,0.06)] transition focus-within:border-[#10A37F]/60 focus-within:bg-white focus-within:shadow-[0_10px_32px_rgba(16,163,127,0.12)] sm:rounded-[28px] sm:px-3 sm:py-2.5 dark:border-white/12 dark:bg-[#2A2B2F] dark:shadow-[0_8px_30px_rgba(0,0,0,0.35)] dark:focus-within:border-[#10A37F]/60 dark:focus-within:bg-[#2F3036]">
            {/* Uploaded Attachments Preview */}
            {attachments.length > 0 && (
              <div className="mb-2.5 flex flex-wrap gap-2 px-1">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="relative flex items-center gap-2 rounded-2xl border border-black/10 bg-white px-2.5 py-1.5 text-xs shadow-xs dark:border-white/12 dark:bg-[#212121]"
                  >
                    {att.kind === 'image' ? (
                      <img
                        src={att.url}
                        alt={att.name}
                        referrerPolicy="no-referrer"
                        className="h-8 w-8 rounded-lg object-cover"
                      />
                    ) : att.kind === 'video' ? (
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#10A37F]/12 text-[#10A37F]">
                        <Video className="h-4 w-4" />
                      </div>
                    ) : att.kind === 'audio' ? (
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/6 text-[#10A37F] dark:bg-white/8">
                        <FileAudio className="h-4 w-4" />
                      </div>
                    ) : (
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/6 text-neutral-600 dark:bg-white/8 dark:text-neutral-300">
                        <FileText className="h-4 w-4" />
                      </div>
                    )}
                    <span className="max-w-[130px] truncate font-medium">{att.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachments((p) => p.filter((x) => x.id !== att.id))}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-neutral-400 transition hover:bg-black/6 hover:text-neutral-800 dark:hover:bg-white/10 dark:hover:text-white"
                      aria-label="Remove attachment"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Unique Active Voice Typing Capsule */}
            {isRecordingVoice && (
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <RealisticMicIcon size={20} active />
                  <span className="font-bold text-red-600 dark:text-red-400">
                    {isBn ? 'শুনছে...' : 'Listening...'}
                  </span>
                  <div className="flex h-5 items-center gap-0.5" aria-hidden="true">
                    {dictationBars.map((lvl, idx) => (
                      <span
                        key={idx}
                        className="w-1 rounded-full bg-red-500 transition-all duration-75"
                        style={{ height: `${Math.round(lvl * 18)}px` }}
                      />
                    ))}
                  </div>
                  <span className="font-mono text-[11px] font-bold tabular-nums text-red-600 dark:text-red-400">
                    {formatTimer(dictationSeconds)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={cancelVoiceDictation}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-red-500/30 bg-white/80 text-red-600 transition hover:bg-red-500/15 active:scale-95 dark:bg-black/30 dark:text-red-300"
                    title={isBn ? 'বাতিল করুন' : 'Cancel'}
                    aria-label={isBn ? 'ভয়েস টাইপিং বাতিল করুন' : 'Cancel voice typing'}
                  >
                    <X className="h-4 w-4 icon-bold" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleVoiceDictation()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-red-500 px-3 text-[11px] font-bold text-white whitespace-nowrap shrink-0 shadow-xs hover:bg-red-600 active:scale-95"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    <span>{isBn ? 'থামান ও লিখুন' : 'Stop & Type'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Realistic Typing Area */}
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={(e) => {
                const files = e.clipboardData?.files;
                if (files && files.length > 0) {
                  void handleAttachFiles(files);
                }
              }}
              onKeyDown={(e) => {
                if (settings.chat.enterToSend) {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={
                isTranscribing
                  ? isBn
                    ? 'আপনার কথা লেখায় রূপান্তর হচ্ছে...'
                    : 'Converting speech to text...'
                  : isBn
                    ? 'Mafia AI-কে মেসেজ লিখুন...'
                    : 'Message Mafia AI...'
              }
              className="min-h-[44px] max-h-48 w-full resize-none bg-transparent px-2.5 py-2 text-[15px] leading-relaxed outline-none placeholder:text-neutral-500 dark:placeholder:text-neutral-400"
            />

            {/* Composer Toolbar */}
            <div className="mt-1.5 flex w-full min-w-0 items-center justify-between gap-1.5 sm:gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                {/* Hidden File Inputs for 3 Upload Types */}
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleAttachFiles(e.target.files, 'image');
                    e.target.value = '';
                  }}
                />
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleAttachFiles(e.target.files, 'video');
                    e.target.value = '';
                  }}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.txt,.md,.csv,.json,.doc,.docx,.xls,.xlsx,.zip,audio/*,*/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleAttachFiles(e.target.files, 'file');
                    e.target.value = '';
                  }}
                />

                {/* + Upload Popup Trigger (Image / Video / File) */}
                <div ref={uploadMenuWrapRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setUploadMenuOpen((o) => !o)}
                    disabled={uploading}
                    className={`flex h-10 w-10 items-center justify-center rounded-2xl border-2 transition active:scale-95 sm:h-11 sm:w-11 ${
                      uploadMenuOpen
                        ? 'border-[#10A37F] bg-[#10A37F]/16 text-[#10A37F] shadow-sm'
                        : 'border-black/12 bg-white text-neutral-800 shadow-xs hover:bg-black/5 dark:border-white/16 dark:bg-[#23242A] dark:text-white dark:hover:bg-white/12'
                    }`}
                    title={isBn ? 'ছবি, ভিডিও বা ফাইল আপলোড করুন' : 'Upload image, video, or file'}
                    aria-label={isBn ? 'আপলোড মেনু' : 'Upload menu'}
                    aria-expanded={uploadMenuOpen}
                  >
                    {uploading ? (
                      <Loader2 className="h-5 w-5 animate-spin text-[#10A37F] icon-bold" />
                    ) : (
                      <Plus className={`h-5 w-5 icon-bold transition-transform ${uploadMenuOpen ? 'rotate-45' : ''}`} />
                    )}
                  </button>

                  {uploadMenuOpen && (
                    <div className="absolute bottom-14 left-0 z-40 w-56 max-w-[calc(100vw-2rem)] rounded-2xl border border-black/12 bg-white/98 p-2 shadow-2xl backdrop-blur-md sm:w-60 dark:border-white/14 dark:bg-[#22242A]/98">
                      <button
                        type="button"
                        onClick={() => {
                          setUploadMenuOpen(false);
                          imageInputRef.current?.click();
                        }}
                        className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#0D0D0D] transition hover:bg-black/5 active:scale-[0.98] dark:text-white dark:hover:bg-white/8"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#10A37F]/16 text-[#10A37F]">
                          <ImagePlus className="h-5 w-5 icon-bold" />
                        </span>
                        <div>
                          <div className="text-[13px] font-bold">{isBn ? 'ছবি আপলোড' : 'Upload Image'}</div>
                          <div className="text-[10px] text-neutral-400">JPG, PNG, WebP</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setUploadMenuOpen(false);
                          videoInputRef.current?.click();
                        }}
                        className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#0D0D0D] transition hover:bg-black/5 active:scale-[0.98] dark:text-white dark:hover:bg-white/8"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/16 text-sky-500">
                          <Video className="h-5 w-5 icon-bold" />
                        </span>
                        <div>
                          <div className="text-[13px] font-bold">{isBn ? 'ভিডিও আপলোড' : 'Upload Video'}</div>
                          <div className="text-[10px] text-neutral-400">MP4, WebM, MOV</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setUploadMenuOpen(false);
                          fileInputRef.current?.click();
                        }}
                        className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#0D0D0D] transition hover:bg-black/5 active:scale-[0.98] dark:text-white dark:hover:bg-white/8"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/16 text-amber-500">
                          <FileUp className="h-5 w-5 icon-bold" />
                        </span>
                        <div>
                          <div className="text-[13px] font-bold">{isBn ? 'ফাইল আপলোড' : 'Upload File'}</div>
                          <div className="text-[10px] text-neutral-400">PDF, Docs, Audio, CSV</div>
                        </div>
                      </button>
                    </div>
                  )}
                </div>

                {/* Bold App-Style Voice Typing Control */}
                <button
                  type="button"
                  onClick={() => void toggleVoiceDictation()}
                  disabled={isTranscribing}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-2xl border-2 px-2.5 text-xs font-bold whitespace-nowrap shrink-0 transition active:scale-95 sm:h-11 sm:gap-2 sm:px-3.5 ${
                    isRecordingVoice
                      ? 'border-red-500 bg-red-500 text-white shadow-md shadow-red-500/25'
                      : isTranscribing
                        ? 'border-[#10A37F]/50 bg-[#10A37F]/14 text-[#10A37F]'
                        : 'border-black/12 bg-white text-neutral-800 shadow-xs hover:bg-black/5 dark:border-white/16 dark:bg-[#23242A] dark:text-white dark:hover:bg-white/12'
                  }`}
                  title={isRecordingVoice ? 'ভয়েস টাইপিং বন্ধ করুন' : 'মুখে বলুন, লেখা হয়ে যাবে'}
                  aria-label={isBn ? 'ভয়েস টাইপিং' : 'Voice typing'}
                >
                  {isTranscribing ? (
                    <Loader2 className="h-5 w-5 animate-spin icon-bold" />
                  ) : isRecordingVoice ? (
                    <Square className="h-4 w-4 fill-current" />
                  ) : (
                    <RealisticMicIcon size={20} active />
                  )}
                  <span className="hidden sm:inline">
                    {isTranscribing
                      ? isBn
                        ? 'লিখছে...'
                        : 'Typing...'
                      : isRecordingVoice
                        ? isBn
                          ? 'থামান'
                          : 'Stop'
                        : isBn
                          ? 'ভয়েস টাইপ'
                          : 'Dictate'}
                  </span>
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                {/* Bold App-Style Live Call Button with Mafia AI Logo & Realistic Call Icon */}
                <button
                  type="button"
                  onClick={onOpenLiveVoice}
                  className="inline-flex h-10 items-center gap-1.5 rounded-2xl border-2 border-[#10A37F]/45 bg-[#10A37F]/14 px-2.5 text-xs font-bold text-[#0B7A5E] whitespace-nowrap shrink-0 shadow-xs transition hover:bg-[#10A37F]/22 active:scale-95 sm:h-11 sm:gap-2 sm:px-3 dark:bg-[#10A37F]/20 dark:text-[#34D399] dark:hover:bg-[#10A37F]/30"
                  title={isBn ? 'সরাসরি লাইভ ভয়েস ও ভিডিও কল শুরু করুন' : 'Start real-time Live Call'}
                >
                  <RealisticCallBadgeIcon logoSize={20} />
                  <span>{isBn ? 'লাইভ কল' : 'Live Call'}</span>
                </button>

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#0D0D0D] text-white shadow-md transition hover:opacity-85 active:scale-95 sm:h-11 sm:w-11 dark:bg-[#ECECEC] dark:text-[#0D0D0D]"
                    title={isBn ? 'উত্তর থামান' : 'Stop generating'}
                    aria-label="Stop generating"
                  >
                    <Square className="h-4 w-4 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={!input.trim() && attachments.length === 0}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#10A37F] text-white shadow-md shadow-[#10A37F]/25 transition hover:bg-[#0E9272] active:scale-95 disabled:bg-neutral-300 disabled:text-neutral-500 disabled:shadow-none sm:h-11 sm:w-11 dark:disabled:bg-white/12 dark:disabled:text-neutral-500"
                    title={isBn ? 'পাঠান' : 'Send message'}
                    aria-label="Send message"
                  >
                    <ArrowUp className="h-5 w-5 icon-bold sm:h-5.5 sm:w-5.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="mt-2 text-center text-[11px] text-neutral-400">
            {settings.chat.enterToSend
              ? isBn
                ? 'Mafia AI কখনো ভুল করতে পারে। গুরুত্বপূর্ণ তথ্য যাচাই করে নিন।'
                : 'Mafia AI can make mistakes. Check important info.'
              : isBn
                ? 'পাঠাতে Ctrl+Enter (বা Cmd+Enter) চাপুন · Mafia AI'
                : 'Press Ctrl+Enter (or Cmd+Enter) to send · Mafia AI'}
          </div>
        </div>
      </div>
    </div>
  );
};
