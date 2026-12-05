import React, { useEffect, useRef, useState } from 'react';
import {
  Captions,
  Clapperboard,
  Download,
  Film,
  Loader2,
  Menu,
  Mic,
  Scissors,
  Upload,
  Volume2,
} from 'lucide-react';
import { apiFetch, downloadAuthedFile, uploadFile } from '../lib/api';
import type { FileItem, MediaHistoryItem, UserSettings } from '../types';

interface VideoStudioViewProps {
  settings: UserSettings;
  initialFileId?: string | null;
  onOpenMobileSidebar: () => void;
}

type EditorTool =
  | 'trim'
  | 'split'
  | 'merge'
  | 'transition_merge'
  | 'crop'
  | 'resize'
  | 'speed'
  | 'text_overlay'
  | 'subtitles'
  | 'audio_edit'
  | 'export';

export const VideoStudioView: React.FC<VideoStudioViewProps> = ({
  settings,
  initialFileId,
  onOpenMobileSidebar,
}) => {
  const isBn = settings.general.language !== 'en';

  const [tab, setTab] = useState<'editor' | 'generate'>('editor');
  const [editorTool, setEditorTool] = useState<EditorTool>('trim');
  const [videoFiles, setVideoFiles] = useState<FileItem[]>([]);
  const [imageFiles, setImageFiles] = useState<FileItem[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState<string>(initialFileId || '');
  const [secondVideoId, setSecondVideoId] = useState<string>('');
  const [history, setHistory] = useState<MediaHistoryItem[]>([]);
  const [activeOutputUrl, setActiveOutputUrl] = useState<string | null>(
    initialFileId ? `/api/files/${initialFileId}` : null
  );

  // Editor parameters
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(5);
  const [splitTime, setSplitTime] = useState(2);
  const [cropW, setCropW] = useState(640);
  const [cropH, setCropH] = useState(360);
  const [cropX, setCropX] = useState(0);
  const [cropY, setCropY] = useState(0);
  const [resolution, setResolution] = useState<'480p' | '720p' | '1080p' | '9:16' | '1:1'>(
    settings.video.quality
  );
  const [speed, setSpeed] = useState(1.0);
  const [overlayText, setOverlayText] = useState('');
  const [overlayPosition, setOverlayPosition] = useState<'top' | 'center' | 'bottom'>('bottom');
  const [overlayColor, setOverlayColor] = useState('#ffffff');
  const [subtitlesSrt, setSubtitlesSrt] = useState(
    '1\n00:00:00,000 --> 00:00:03,000\nMafia AI Studio'
  );
  const [muteOriginal, setMuteOriginal] = useState(false);
  const [originalVolume, setOriginalVolume] = useState(1.0);
  const [voiceoverText, setVoiceoverText] = useState('');
  const [voiceoverFileId, setVoiceoverFileId] = useState('');
  const [musicFileId, setMusicFileId] = useState('');
  const [transitionType, setTransitionType] = useState<'fade' | 'wipeleft' | 'slideright'>('fade');
  const [renderProvider, setRenderProvider] = useState<'auto' | 'ffmpeg' | 'shotstack'>('auto');
  const [exportFormat, setExportFormat] = useState<'mp4' | 'webm' | 'mov'>(
    settings.video.exportFormat
  );

  // AI Video Gen
  const [genMode, setGenMode] = useState<'text_to_video' | 'image_to_video'>('text_to_video');
  const [genPrompt, setGenPrompt] = useState('');
  const [genImageId, setGenImageId] = useState('');
  const [genAspect, setGenAspect] = useState<'16:9' | '9:16'>('16:9');
  const [genDuration, setGenDuration] = useState('5s');
  const [genProvider, setGenProvider] = useState<'auto' | 'gemini' | 'runway' | 'luma'>('auto');
  const [providerAvail, setProviderAvail] = useState<Record<string, boolean>>({ gemini: true, ffmpeg: true });

  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);

  const loadData = async () => {
    try {
      const [filesRes, imgsRes, histRes] = await Promise.all([
        apiFetch<{ files: FileItem[] }>('/api/files?category=video'),
        apiFetch<{ files: FileItem[] }>('/api/files?category=image'),
        apiFetch<{ items: MediaHistoryItem[] }>('/api/videos/history'),
      ]);
      setVideoFiles(filesRes.files);
      setImageFiles(imgsRes.files);
      setHistory(histRes.items);
      if (!selectedVideoId && filesRes.files.length > 0) {
        setSelectedVideoId(filesRes.files[0].id);
        setActiveOutputUrl(filesRes.files[0].url);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadData();
    apiFetch<{ providers: Record<string, boolean> }>('/api/providers/status')
      .then((res) => setProviderAvail(res.providers))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (initialFileId) {
      setSelectedVideoId(initialFileId);
      setActiveOutputUrl(`/api/files/${initialFileId}`);
    }
  }, [initialFileId]);

  const handleVideoUpload = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadFile(file, 'video');
      await loadData();
      setSelectedVideoId(uploaded.id);
      setActiveOutputUrl(uploaded.url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBn
            ? 'ভিডিও আপলোড করা যায়নি।'
            : 'Video upload failed.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleVoiceoverUpload = async (file?: File, isMusic = false) => {
    if (!file) return;
    setUploading(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadFile(file, 'audio');
      if (isMusic) {
        setMusicFileId(uploaded.id);
      } else {
        setVoiceoverFileId(uploaded.id);
      }
      setStatusMsg(isBn ? `অডিও যুক্ত হয়েছে: ${uploaded.name}` : `Audio track attached: ${uploaded.name}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBn
            ? 'অডিও আপলোড করা যায়নি।'
            : 'Audio upload failed.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleAutoSubtitles = async () => {
    if (!selectedVideoId) return;
    setLoading(true);
    setErrorMsg('');
    setStatusMsg(
      isBn
        ? 'ভিডিওর কথা শুনে SRT সাবটাইটেল তৈরি হচ্ছে...'
        : 'Transcribing video audio into SRT subtitles...'
    );
    try {
      const res = await apiFetch<{ srt: string }>('/api/videos/auto-subtitles', {
        method: 'POST',
        body: JSON.stringify({ fileId: selectedVideoId }),
      });
      setSubtitlesSrt(res.srt);
      setStatusMsg(
        isBn
          ? 'সাবটাইটেল তৈরি হয়েছে! ভিডিওতে যুক্ত করতে নিচে সেভ ও এক্সপোর্ট চাপুন।'
          : 'Subtitles generated! Click Apply & Export to burn into video.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBn
            ? 'সাবটাইটেল তৈরি করা যায়নি।'
            : 'Subtitle generation failed.'
      );
      setStatusMsg('');
    } finally {
      setLoading(false);
    }
  };

  const handleProcessVideo = async () => {
    if (!selectedVideoId) {
      setErrorMsg(isBn ? 'প্রথমে একটি ভিডিও নির্বাচন বা আপলোড করুন।' : 'Please upload or select a source video first.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    setStatusMsg(isBn ? 'ভিডিও প্রসেসিং চলছে...' : `Processing (${editorTool})...`);
    try {
      const payload: Record<string, unknown> = {
        fileId: selectedVideoId,
        operation: editorTool,
        exportFormat,
      };
      if (editorTool === 'trim') {
        payload.startTime = startTime;
        payload.endTime = endTime;
      } else if (editorTool === 'split') {
        payload.splitTime = splitTime;
      } else if (editorTool === 'merge') {
        payload.secondFileId = secondVideoId;
      } else if (editorTool === 'transition_merge') {
        payload.secondFileId = secondVideoId;
        payload.transitionType = transitionType;
        payload.musicFileId = musicFileId || undefined;
        payload.overlayText = overlayText || undefined;
        payload.renderProvider = renderProvider;
        payload.resolution = resolution;
      } else if (editorTool === 'crop') {
        payload.cropW = cropW;
        payload.cropH = cropH;
        payload.cropX = cropX;
        payload.cropY = cropY;
      } else if (editorTool === 'resize' || editorTool === 'export') {
        payload.resolution = resolution;
      } else if (editorTool === 'speed') {
        payload.speed = speed;
      } else if (editorTool === 'text_overlay') {
        payload.overlayText = overlayText;
        payload.overlayPosition = overlayPosition;
        payload.overlayColor = overlayColor;
      } else if (editorTool === 'subtitles') {
        payload.subtitlesSrt = subtitlesSrt;
      } else if (editorTool === 'audio_edit') {
        payload.muteOriginal = muteOriginal;
        payload.originalVolume = originalVolume;
        payload.voiceoverText = voiceoverText;
        payload.voiceoverFileId = voiceoverFileId;
        payload.musicFileId = musicFileId || undefined;
      }

      const res = await apiFetch<{ item?: MediaHistoryItem; items?: MediaHistoryItem[] }>(
        '/api/videos/process',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );

      if (res.items && res.items.length > 0) {
        setHistory((prev) => [...res.items!, ...prev]);
        setActiveOutputUrl(res.items[0].outputUrl);
        setStatusMsg(
          isBn
            ? `${res.items.length}টি ক্লিপ সফলভাবে ভাগ করা হয়েছে।`
            : `Split into ${res.items.length} clips successfully.`
        );
      } else if (res.item) {
        setHistory((prev) => [res.item!, ...prev]);
        setActiveOutputUrl(res.item.outputUrl);
        if (res.item.outputFileId) setSelectedVideoId(res.item.outputFileId);
        setStatusMsg(isBn ? 'ভিডিও প্রসেসিং ও এক্সপোর্ট সম্পন্ন হয়েছে।' : 'Video processed and exported.');
      }
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBn
            ? 'ভিডিও প্রসেস করা যায়নি।'
            : 'Video processing failed.'
      );
      setStatusMsg('');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateAiVideo = async () => {
    setLoading(true);
    setErrorMsg('');
    setStatusMsg(
      isBn ? 'Mafia AI দিয়ে ভিডিও তৈরি হচ্ছে...' : 'Creating Mafia AI video...'
    );
    try {
      const res = await apiFetch<{ item: MediaHistoryItem }>('/api/videos/generate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: genPrompt,
          mode: genMode,
          imageFileId: genMode === 'image_to_video' ? genImageId : undefined,
          aspectRatio: genAspect,
          duration: genDuration,
          resolution: settings.video.quality,
          provider: genProvider,
        }),
      });
      setHistory((prev) => [res.item, ...prev]);
      setActiveOutputUrl(res.item.outputUrl);
      if (res.item.outputFileId) setSelectedVideoId(res.item.outputFileId);
      setStatusMsg(isBn ? 'ভিডিও সফলভাবে তৈরি হয়েছে।' : 'Video generated successfully.');
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBn
            ? 'এআই ভিডিও তৈরি করা যায়নি।'
            : 'AI video generation failed.'
      );
      setStatusMsg('');
    } finally {
      setLoading(false);
    }
  };

  const editorTools: Array<{ id: EditorTool; label: string }> = [
    { id: 'trim', label: isBn ? 'কাটুন (Trim)' : 'Trim' },
    { id: 'split', label: isBn ? 'ভাগ করুন' : 'Split' },
    { id: 'merge', label: isBn ? 'জোড়া লাগান' : 'Merge' },
    { id: 'transition_merge', label: isBn ? 'ট্রানজিশন + মিউজিক' : 'Transitions & Mix' },
    { id: 'crop', label: isBn ? 'ক্রপ' : 'Crop' },
    { id: 'resize', label: isBn ? 'সাইজ' : 'Resize' },
    { id: 'speed', label: isBn ? 'গতি' : 'Speed' },
    { id: 'text_overlay', label: isBn ? 'টেক্সট যোগ' : 'Text Overlay' },
    { id: 'subtitles', label: isBn ? 'সাবটাইটেল' : 'Subtitles' },
    { id: 'audio_edit', label: isBn ? 'অডিও ও ভয়েস' : 'Audio & Voice' },
    { id: 'export', label: isBn ? 'এক্সপোর্ট' : 'Export' },
  ];

  const activeToolLabel = editorTools.find((t) => t.id === editorTool)?.label || editorTool;

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-white text-[#0D0D0D] dark:bg-[#121212] dark:text-[#ECECEC]">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-black/8 px-3 sm:px-4 dark:border-white/8">
        <div className="flex items-center gap-2 min-w-0 sm:gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-black/[0.04] hover:bg-black/8 active:scale-95 md:hidden dark:bg-white/[0.06] dark:hover:bg-white/12"
            aria-label={isBn ? 'মেনু খুলুন' : 'Open menu'}
          >
            <Menu className="h-5.5 w-5.5 icon-bold" />
          </button>
          <Film className="h-5.5 w-5.5 shrink-0 text-[#10A37F] icon-bold" />
          <h1 className="truncate font-display text-base font-bold">
            {isBn ? 'ভিডিও স্টুডিও' : 'Video Studio'}
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="flex rounded-2xl bg-black/6 p-1 text-xs font-semibold dark:bg-white/8">
            <button
              type="button"
              onClick={() => setTab('editor')}
              className={`rounded-xl px-3 py-1.5 transition ${
                tab === 'editor' ? 'bg-white shadow-xs dark:bg-[#2F2F2F]' : 'text-neutral-500'
              }`}
            >
              {isBn ? 'এডিটর' : 'Editor'}
            </button>
            <button
              type="button"
              onClick={() => setTab('generate')}
              className={`rounded-xl px-3 py-1.5 transition ${
                tab === 'generate' ? 'bg-white shadow-xs dark:bg-[#2F2F2F]' : 'text-neutral-500'
              }`}
            >
              {isBn ? 'এআই ভিডিও' : 'AI Generate'}
            </button>
          </div>

          <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-2xl border-2 border-black/12 px-3 py-1.5 text-xs font-bold hover:bg-black/4 active:scale-95 dark:border-white/15 dark:hover:bg-white/8">
            <Upload className="h-4 w-4 icon-bold" />
            <span className="hidden sm:inline">
              {uploading ? (isBn ? 'আপলোড হচ্ছে...' : 'Uploading...') : isBn ? 'ভিডিও আপলোড' : 'Upload Video'}
            </span>
            <input
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => void handleVideoUpload(e.target.files?.[0])}
            />
          </label>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Panel */}
          <div className="space-y-4 lg:col-span-5">
            {tab === 'editor' ? (
              <>
                <div className="rounded-2xl border border-black/10 bg-[#F9F9F9] p-4 dark:border-white/10 dark:bg-[#191919]">
                  <label className="mb-1.5 block text-xs font-semibold">
                    {isBn ? 'মূল ভিডিও নির্বাচন করুন' : 'Source Video'}
                  </label>
                  <select
                    value={selectedVideoId}
                    onChange={(e) => {
                      setSelectedVideoId(e.target.value);
                      setActiveOutputUrl(e.target.value ? `/api/files/${e.target.value}` : null);
                    }}
                    className="w-full rounded-xl border border-black/12 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#242424]"
                  >
                    <option value="">
                      {isBn ? '-- আপলোড বা তৈরি করা ভিডিও বাছুন --' : '-- Select uploaded or generated video --'}
                    </option>
                    {videoFiles.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>

                  <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {editorTools.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setEditorTool(t.id)}
                        className={`rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                          editorTool === t.id
                            ? 'bg-[#10A37F] text-white'
                            : 'bg-white text-neutral-700 hover:bg-black/5 dark:bg-[#242424] dark:text-neutral-300 dark:hover:bg-white/8'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tool-specific controls */}
                <div className="rounded-2xl border border-black/10 bg-[#F9F9F9] p-4 text-xs dark:border-white/10 dark:bg-[#191919]">
                  {editorTool === 'trim' && (
                    <div className="space-y-3">
                      <div className="font-semibold">
                        {isBn ? 'ভিডিওর অংশ কাটুন (সেকেন্ডে)' : 'Trim Clip (Seconds)'}
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="mb-1 block text-neutral-500">
                            {isBn ? 'শুরু (সেকেন্ড)' : 'Start (s)'}
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={0.5}
                            value={startTime}
                            onChange={(e) => setStartTime(Number(e.target.value))}
                            className="w-full rounded-lg border border-black/12 bg-white px-2.5 py-1.5 font-mono dark:border-white/15 dark:bg-[#242424]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-neutral-500">
                            {isBn ? 'শেষ (সেকেন্ড)' : 'End (s)'}
                          </label>
                          <input
                            type="number"
                            min={0.5}
                            step={0.5}
                            value={endTime}
                            onChange={(e) => setEndTime(Number(e.target.value))}
                            className="w-full rounded-lg border border-black/12 bg-white px-2.5 py-1.5 font-mono dark:border-white/15 dark:bg-[#242424]"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (videoRef.current)
                            setStartTime(Number(videoRef.current.currentTime.toFixed(1)));
                        }}
                        className="rounded-lg border border-black/12 px-2.5 py-1 hover:bg-black/5 dark:border-white/15"
                      >
                        {isBn ? 'বর্তমান প্লেয়ার সময় শুরুর স্থানে নিন' : 'Set Start = Player Time'}
                      </button>
                    </div>
                  )}

                  {editorTool === 'split' && (
                    <div className="space-y-2">
                      <div className="font-semibold">
                        {isBn ? 'ভিডিও দুই ভাগে ভাগ করুন' : 'Split Video Into Two Clips'}
                      </div>
                      <label className="block text-neutral-500">
                        {isBn ? 'ভাগ করার সময় (সেকেন্ড)' : 'Split Timestamp (seconds)'}
                      </label>
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={splitTime}
                        onChange={(e) => setSplitTime(Number(e.target.value))}
                        className="w-full rounded-lg border border-black/12 bg-white px-2.5 py-1.5 font-mono dark:border-white/15 dark:bg-[#242424]"
                      />
                    </div>
                  )}

                  {(editorTool === 'merge' || editorTool === 'transition_merge') && (
                    <div className="space-y-3">
                      <div className="font-semibold">
                        {editorTool === 'transition_merge'
                          ? isBn
                            ? 'ট্রানজিশন, মিউজিক ও টেক্সটসহ ভিডিও রেন্ডার'
                            : 'Cloud/FFmpeg Transition, Music & Mix'
                          : isBn
                            ? 'দ্বিতীয় ভিডিওর সাথে জোড়া দিন'
                            : 'Merge With Second Video'}
                      </div>
                      <select
                        value={secondVideoId}
                        onChange={(e) => setSecondVideoId(e.target.value)}
                        className="w-full rounded-lg border border-black/12 bg-white px-2.5 py-2 dark:border-white/15 dark:bg-[#242424]"
                      >
                        <option value="">
                          {isBn ? '-- দ্বিতীয় ভিডিও ক্লিপ বেছে নিন --' : '-- Select second clip --'}
                        </option>
                        {videoFiles.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>

                      {editorTool === 'transition_merge' && (
                        <div className="space-y-2.5 pt-1">
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="mb-1 block text-[11px] text-neutral-500">
                                {isBn ? 'ট্রানজিশন' : 'Transition'}
                              </label>
                              <select
                                value={transitionType}
                                onChange={(e) =>
                                  setTransitionType(e.target.value as 'fade' | 'wipeleft' | 'slideright')
                                }
                                className="w-full rounded-lg border border-black/12 bg-white px-2 py-1.5 dark:border-white/15 dark:bg-[#242424]"
                              >
                                <option value="fade">Fade</option>
                                <option value="wipeleft">Wipe Left</option>
                                <option value="slideright">Slide Right</option>
                              </select>
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] text-neutral-500">
                                {isBn ? 'রেন্ডার ইঞ্জিন' : 'Render Engine'}
                              </label>
                              <select
                                value={renderProvider}
                                onChange={(e) =>
                                  setRenderProvider(e.target.value as 'auto' | 'ffmpeg' | 'shotstack')
                                }
                                className="w-full rounded-lg border border-black/12 bg-white px-2 py-1.5 dark:border-white/15 dark:bg-[#242424]"
                              >
                                <option value="auto">Auto (FFmpeg / Cloud)</option>
                                <option value="ffmpeg">FFmpeg Local ✓</option>
                                <option value="shotstack">
                                  Shotstack Cloud{providerAvail.shotstack ? ' ✓' : ' · Secret'}
                                </option>
                              </select>
                            </div>
                          </div>

                          <div>
                            <label className="mb-1 block text-[11px] text-neutral-500">
                              {isBn ? 'টাইটেল টেক্সট (ঐচ্ছিক)' : 'Overlay Title (Optional)'}
                            </label>
                            <input
                              type="text"
                              value={overlayText}
                              onChange={(e) => setOverlayText(e.target.value)}
                              placeholder={isBn ? 'ভিডিও টাইটেল লিখুন...' : 'Optional title overlay...'}
                              className="w-full rounded-lg border border-black/12 bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#242424]"
                            />
                          </div>

                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-black/12 px-2.5 py-1.5 hover:bg-black/5 dark:border-white/15">
                            <Volume2 className="h-3.5 w-3.5 text-[#10A37F]" />
                            <span>
                              {musicFileId
                                ? isBn
                                  ? 'ব্যাকগ্রাউন্ড মিউজিক যুক্ত হয়েছে ✓'
                                  : 'Background Music Attached ✓'
                                : isBn
                                  ? 'ব্যাকগ্রাউন্ড মিউজিক যোগ করুন (MP3/WAV)'
                                  : 'Add Background Music (MP3/WAV)'}
                            </span>
                            <input
                              type="file"
                              accept="audio/*"
                              className="hidden"
                              onChange={(e) => void handleVoiceoverUpload(e.target.files?.[0], true)}
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  )}

                  {editorTool === 'crop' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-neutral-500">
                          {isBn ? 'প্রস্থ (px)' : 'Width (px)'}
                        </label>
                        <input
                          type="number"
                          value={cropW}
                          onChange={(e) => setCropW(Number(e.target.value))}
                          className="w-full rounded-lg border border-black/12 bg-white px-2 py-1.5 font-mono dark:border-white/15 dark:bg-[#242424]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-neutral-500">
                          {isBn ? 'উচ্চতা (px)' : 'Height (px)'}
                        </label>
                        <input
                          type="number"
                          value={cropH}
                          onChange={(e) => setCropH(Number(e.target.value))}
                          className="w-full rounded-lg border border-black/12 bg-white px-2 py-1.5 font-mono dark:border-white/15 dark:bg-[#242424]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-neutral-500">Offset X</label>
                        <input
                          type="number"
                          value={cropX}
                          onChange={(e) => setCropX(Number(e.target.value))}
                          className="w-full rounded-lg border border-black/12 bg-white px-2 py-1.5 font-mono dark:border-white/15 dark:bg-[#242424]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-neutral-500">Offset Y</label>
                        <input
                          type="number"
                          value={cropY}
                          onChange={(e) => setCropY(Number(e.target.value))}
                          className="w-full rounded-lg border border-black/12 bg-white px-2 py-1.5 font-mono dark:border-white/15 dark:bg-[#242424]"
                        />
                      </div>
                    </div>
                  )}

                  {(editorTool === 'resize' || editorTool === 'export') && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-neutral-500">
                          {isBn ? 'রেজোলিউশন / অনুপাত' : 'Resolution / Aspect'}
                        </label>
                        <select
                          value={resolution}
                          onChange={(e) =>
                            setResolution(e.target.value as '480p' | '720p' | '1080p' | '9:16' | '1:1')
                          }
                          className="w-full rounded-lg border border-black/12 bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#242424]"
                        >
                          <option value="480p">480p SD</option>
                          <option value="720p">720p HD</option>
                          <option value="1080p">1080p Full HD</option>
                          <option value="9:16">{isBn ? '৯:১৬ রিলস / শর্টস' : '9:16 Vertical (Reels/Shorts)'}</option>
                          <option value="1:1">{isBn ? '১:১ বর্গাকার' : '1:1 Square'}</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-neutral-500">
                          {isBn ? 'ফরম্যাট' : 'Format'}
                        </label>
                        <select
                          value={exportFormat}
                          onChange={(e) => setExportFormat(e.target.value as 'mp4' | 'webm' | 'mov')}
                          className="w-full rounded-lg border border-black/12 bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#242424]"
                        >
                          <option value="mp4">MP4 (H.264)</option>
                          <option value="webm">WebM (VP9)</option>
                          <option value="mov">MOV</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {editorTool === 'speed' && (
                    <div className="space-y-2">
                      <div className="flex justify-between font-semibold">
                        <span>{isBn ? 'ভিডিওর গতি' : 'Playback Speed'}</span>
                        <span className="font-mono tabular-nums">{speed.toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={2.0}
                        step={0.1}
                        value={speed}
                        onChange={(e) => setSpeed(Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                  )}

                  {editorTool === 'text_overlay' && (
                    <div className="space-y-3">
                      <input
                        type="text"
                        value={overlayText}
                        onChange={(e) => setOverlayText(e.target.value)}
                        placeholder={isBn ? 'ভিডিওতে যে লেখাটি দেখাতে চান লিখুন...' : 'Enter overlay text...'}
                        className="w-full rounded-lg border border-black/12 bg-white px-3 py-2 dark:border-white/15 dark:bg-[#242424]"
                      />
                      <div className="flex items-center gap-3">
                        <select
                          value={overlayPosition}
                          onChange={(e) =>
                            setOverlayPosition(e.target.value as 'top' | 'center' | 'bottom')
                          }
                          className="rounded-lg border border-black/12 bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#242424]"
                        >
                          <option value="top">{isBn ? 'উপরে' : 'Top'}</option>
                          <option value="center">{isBn ? 'মাঝখানে' : 'Center'}</option>
                          <option value="bottom">{isBn ? 'নিচে' : 'Bottom'}</option>
                        </select>
                        <label className="flex items-center gap-2">
                          <span>{isBn ? 'রঙ' : 'Color'}</span>
                          <input
                            type="color"
                            value={overlayColor}
                            onChange={(e) => setOverlayColor(e.target.value)}
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  {editorTool === 'subtitles' && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{isBn ? 'সাবটাইটেল (SRT)' : 'Subtitles (SRT)'}</span>
                        <button
                          type="button"
                          onClick={() => void handleAutoSubtitles()}
                          disabled={loading || !selectedVideoId}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#10A37F]/15 px-2.5 py-1 font-medium text-[#10A37F] hover:bg-[#10A37F]/25"
                        >
                          <Captions className="h-3.5 w-3.5" />
                          <span>{isBn ? 'অটো সাবটাইটেল' : 'Auto-Transcribe Audio'}</span>
                        </button>
                      </div>
                      <textarea
                        rows={5}
                        value={subtitlesSrt}
                        onChange={(e) => setSubtitlesSrt(e.target.value)}
                        className="w-full rounded-lg border border-black/12 bg-white p-2 font-mono text-[11px] dark:border-white/15 dark:bg-[#242424]"
                      />
                    </div>
                  )}

                  {editorTool === 'audio_edit' && (
                    <div className="space-y-3">
                      <label className="flex items-center gap-2 font-medium">
                        <input
                          type="checkbox"
                          checked={muteOriginal}
                          onChange={(e) => setMuteOriginal(e.target.checked)}
                        />
                        <span>{isBn ? 'মূল ভিডিওর শব্দ মিউট করুন' : 'Mute original video audio'}</span>
                      </label>
                      {!muteOriginal && (
                        <div>
                          <div className="flex justify-between">
                            <span>{isBn ? 'মূল অডিও ভলিউম' : 'Original Volume'}</span>
                            <span className="font-mono tabular-nums">
                              {Math.round(originalVolume * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={2}
                            step={0.1}
                            value={originalVolume}
                            onChange={(e) => setOriginalVolume(Number(e.target.value))}
                            className="w-full"
                          />
                        </div>
                      )}
                      <div>
                        <label className="mb-1 flex items-center gap-1.5 font-medium">
                          <Mic className="h-3.5 w-3.5 text-[#10A37F]" />
                          <span>{isBn ? 'এআই ভয়েসওভার স্ক্রিপ্ট (ঐচ্ছিক)' : 'AI Voiceover Script (Optional)'}</span>
                        </label>
                        <textarea
                          rows={2}
                          value={voiceoverText}
                          onChange={(e) => setVoiceoverText(e.target.value)}
                          placeholder={
                            isBn
                              ? 'ভিডিওতে যোগ করার জন্য বাংলা বা ইংরেজি কথা লিখুন...'
                              : 'Type narration in English or Bengali to synthesize and mix...'
                          }
                          className="w-full rounded-lg border border-black/12 bg-white p-2 dark:border-white/15 dark:bg-[#242424]"
                        />
                      </div>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-black/12 px-2.5 py-1.5 hover:bg-black/5 dark:border-white/15">
                        <Volume2 className="h-3.5 w-3.5" />
                        <span>{isBn ? 'অথবা অডিও ফাইল আপলোড করুন' : 'Or Upload Voiceover Audio'}</span>
                        <input
                          type="file"
                          accept="audio/*"
                          className="hidden"
                          onChange={(e) => void handleVoiceoverUpload(e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleProcessVideo()}
                  disabled={loading || !selectedVideoId}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#10A37F] py-2.5 text-sm font-semibold text-white transition hover:bg-[#0E9272] disabled:opacity-40"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Scissors className="h-4 w-4" />}
                  <span>
                    {loading
                      ? isBn
                        ? 'ভিডিও রেন্ডার হচ্ছে...'
                        : 'Rendering Video...'
                      : isBn
                        ? `${activeToolLabel} প্রয়োগ ও এক্সপোর্ট করুন`
                        : `Apply ${activeToolLabel} & Export`}
                  </span>
                </button>
              </>
            ) : (
              <div className="space-y-4 rounded-2xl border border-black/10 bg-[#F9F9F9] p-4 text-xs dark:border-white/10 dark:bg-[#191919]">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setGenMode('text_to_video')}
                    className={`rounded-xl py-2 font-medium ${
                      genMode === 'text_to_video'
                        ? 'bg-[#10A37F] text-white'
                        : 'bg-white dark:bg-[#242424]'
                    }`}
                  >
                    {isBn ? 'লেখা থেকে ভিডিও' : 'Text-to-Video'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGenMode('image_to_video')}
                    className={`rounded-xl py-2 font-medium ${
                      genMode === 'image_to_video'
                        ? 'bg-[#10A37F] text-white'
                        : 'bg-white dark:bg-[#242424]'
                    }`}
                  >
                    {isBn ? 'ছবি থেকে ভিডিও' : 'Image-to-Video'}
                  </button>
                </div>

                {genMode === 'image_to_video' && (
                  <div>
                    <label className="mb-1 block font-semibold">
                      {isBn ? 'শুরুর ছবি নির্বাচন করুন' : 'Starting Image Frame'}
                    </label>
                    <select
                      value={genImageId}
                      onChange={(e) => setGenImageId(e.target.value)}
                      className="w-full rounded-xl border border-black/12 bg-white px-3 py-2 dark:border-white/15 dark:bg-[#242424]"
                    >
                      <option value="">
                        {isBn ? '-- লাইব্রেরি থেকে ছবি বেছে নিন --' : '-- Select image from library --'}
                      </option>
                      {imageFiles.map((img) => (
                        <option key={img.id} value={img.id}>
                          {img.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="mb-1 block font-semibold">
                    {isBn ? 'ভিডিও প্রম্পট (দৃশ্য বর্ণনা)' : 'Video Prompt'}
                  </label>
                  <textarea
                    rows={3}
                    value={genPrompt}
                    onChange={(e) => setGenPrompt(e.target.value)}
                    placeholder={
                      isBn
                        ? 'কী ধরনের ভিডিও দৃশ্য, আলো বা গতি চান তা বাংলায় বা ইংরেজিতে লিখুন...'
                        : 'Describe motion, camera angle, lighting, and scene...'
                    }
                    className="w-full rounded-xl border border-black/12 bg-white p-3 text-sm outline-none dark:border-white/15 dark:bg-[#242424]"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-neutral-500">
                      {isBn ? 'ভিডিও ইঞ্জিন' : 'Engine'}
                    </label>
                    <select
                      value={genProvider}
                      onChange={(e) =>
                        setGenProvider(e.target.value as 'auto' | 'gemini' | 'runway' | 'luma')
                      }
                      className="w-full rounded-lg border border-black/12 bg-white px-2 py-1.5 dark:border-white/15 dark:bg-[#242424]"
                    >
                      <option value="auto">Auto</option>
                      <option value="gemini">Mafia AI{providerAvail.gemini ? ' ✓' : ''}</option>
                      <option value="runway">Runway{providerAvail.runway ? ' ✓' : ' · Secret'}</option>
                      <option value="luma">Luma{providerAvail.luma ? ' ✓' : ' · Secret'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-neutral-500">
                      {isBn ? 'অনুপাত (Ratio)' : 'Aspect Ratio'}
                    </label>
                    <select
                      value={genAspect}
                      onChange={(e) => setGenAspect(e.target.value as '16:9' | '9:16')}
                      className="w-full rounded-lg border border-black/12 bg-white px-2 py-1.5 dark:border-white/15 dark:bg-[#242424]"
                    >
                      <option value="16:9">{isBn ? '১৬:৯ ল্যান্ডস্কেপ' : '16:9 Landscape'}</option>
                      <option value="9:16">{isBn ? '৯:১৬ পোর্ট্রেট' : '9:16 Portrait'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-neutral-500">
                      {isBn ? 'সময়কাল' : 'Duration'}
                    </label>
                    <select
                      value={genDuration}
                      onChange={(e) => setGenDuration(e.target.value)}
                      className="w-full rounded-lg border border-black/12 bg-white px-2 py-1.5 dark:border-white/15 dark:bg-[#242424]"
                    >
                      <option value="5s">{isBn ? '৫ সেকেন্ড' : '5 seconds'}</option>
                      <option value="8s">{isBn ? '৮ সেকেন্ড' : '8 seconds'}</option>
                      <option value="10s">{isBn ? '১০ সেকেন্ড' : '10 seconds'}</option>
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleGenerateAiVideo()}
                  disabled={loading || !genPrompt.trim()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#10A37F] py-2.5 text-sm font-semibold text-white transition hover:bg-[#0E9272] disabled:opacity-40"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clapperboard className="h-4 w-4" />}
                  <span>
                    {loading
                      ? isBn
                        ? 'ভিডিও তৈরি হচ্ছে...'
                        : 'Generating Video...'
                      : isBn
                        ? 'Mafia AI ভিডিও তৈরি করুন'
                        : 'Generate AI Video'}
                  </span>
                </button>
              </div>
            )}

            {statusMsg && (
              <div className="rounded-xl border border-[#10A37F]/30 bg-[#10A37F]/10 p-3 text-xs text-[#0B7A5E] dark:text-[#6EE7B7]">
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300"
              >
                {errorMsg}
              </div>
            )}
          </div>

          {/* Right Preview & History */}
          <div className="space-y-6 lg:col-span-7">
            <div className="rounded-2xl border border-black/10 bg-[#F9F9F9] p-4 dark:border-white/10 dark:bg-[#191919]">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold">
                  {isBn ? 'ভিডিও প্রিভিউ' : 'Video Preview'}
                </span>
                {activeOutputUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      void downloadAuthedFile(`${activeOutputUrl}?download=1`, 'mafia-video.mp4').catch(
                        (err) =>
                          setErrorMsg(
                            err instanceof Error
                              ? err.message
                              : isBn
                                ? 'ডাউনলোড করা যায়নি।'
                                : 'Download failed.'
                          )
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#10A37F] px-3 py-1 text-xs font-medium text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{isBn ? 'এক্সপোর্ট / ডাউনলোড' : 'Export / Download'}</span>
                  </button>
                )}
              </div>

              {activeOutputUrl ? (
                <video
                  ref={videoRef}
                  key={activeOutputUrl}
                  src={activeOutputUrl}
                  controls
                  playsInline
                  className="aspect-video w-full rounded-xl bg-black"
                />
              ) : (
                <div className="flex aspect-video w-full flex-col items-center justify-center rounded-xl border border-dashed border-black/15 text-xs text-neutral-400 dark:border-white/15">
                  <Film className="mb-2 h-6 w-6 opacity-60" />
                  <p>
                    {isBn
                      ? 'প্রিভিউ, এডিট ও এক্সপোর্ট করতে একটি ভিডিও আপলোড বা তৈরি করুন।'
                      : 'Upload a video or generate one to preview, edit, and export.'}
                  </p>
                </div>
              )}
            </div>

            <div>
              <h2 className="mb-3 text-sm font-semibold">
                {isBn ? 'এক্সপোর্ট ও ভিডিও ইতিহাস' : 'Export & Video History'}
              </h2>
              {history.length === 0 ? (
                <p className="text-xs text-neutral-400">
                  {isBn ? 'এখনো কোনো ভিডিও তৈরি বা রেন্ডার করা হয়নি।' : 'No rendered or generated videos yet.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {history.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-xl border border-black/10 bg-[#F9F9F9] p-3 dark:border-white/10 dark:bg-[#191919]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveOutputUrl(item.outputUrl);
                          if (item.outputFileId) setSelectedVideoId(item.outputFileId);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="text-xs font-semibold capitalize">
                          {item.action.replace('_', ' ')}
                        </div>
                        <div className="truncate text-[11px] text-neutral-500">{item.prompt}</div>
                      </button>
                      {item.outputUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            void downloadAuthedFile(
                              `${item.outputUrl}?download=1`,
                              `mafia-video-${item.id}.mp4`
                            ).catch((err) =>
                              setErrorMsg(
                                err instanceof Error
                                  ? err.message
                                  : isBn
                                    ? 'ডাউনলোড করা যায়নি।'
                                    : 'Download failed.'
                              )
                            )
                          }
                          className="ml-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-black/10 hover:bg-black/5 dark:border-white/15"
                          title={isBn ? 'ডাউনলোড' : 'Download'}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
