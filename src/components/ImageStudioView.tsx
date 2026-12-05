import React, { useEffect, useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  Layers,
  Loader2,
  Menu,
  SlidersHorizontal,
  Upload,
  Wand2,
} from 'lucide-react';
import { apiFetch, downloadAuthedFile, uploadFile } from '../lib/api';
import type { MediaHistoryItem, UserSettings } from '../types';

interface ImageStudioViewProps {
  settings: UserSettings;
  initialFileId?: string | null;
  onOpenMobileSidebar: () => void;
}

type ImageTool =
  | 'generate'
  | 'edit'
  | 'image_to_image'
  | 'bg_remove'
  | 'bg_replace'
  | 'obj_remove'
  | 'obj_add'
  | 'enhance'
  | 'upscale'
  | 'variation'
  | 'local_adjust';

const TOOL_OPTIONS: Array<{
  id: ImageTool;
  label: string;
  labelBn: string;
  needsSource: boolean;
  needsPrompt: boolean;
}> = [
  { id: 'generate', label: 'Generate Image', labelBn: 'নতুন ছবি তৈরি', needsSource: false, needsPrompt: true },
  { id: 'edit', label: 'Edit Image', labelBn: 'ছবি এডিট', needsSource: true, needsPrompt: true },
  { id: 'image_to_image', label: 'Image-to-Image', labelBn: 'ছবি থেকে ছবি', needsSource: true, needsPrompt: true },
  { id: 'bg_remove', label: 'Background Removal', labelBn: 'ব্যাকগ্রাউন্ড রিমুভ', needsSource: true, needsPrompt: false },
  { id: 'bg_replace', label: 'Background Replacement', labelBn: 'ব্যাকগ্রাউন্ড বদলানো', needsSource: true, needsPrompt: true },
  { id: 'obj_remove', label: 'Object Removal', labelBn: 'অবজেক্ট রিমুভ', needsSource: true, needsPrompt: true },
  { id: 'obj_add', label: 'Object Addition', labelBn: 'অবজেক্ট যোগ', needsSource: true, needsPrompt: true },
  { id: 'enhance', label: 'AI Enhance', labelBn: 'এআই এনহ্যান্স', needsSource: true, needsPrompt: false },
  { id: 'upscale', label: 'Upscale 2x (Studio Engine)', labelBn: 'আপস্কেল ২x (HD)', needsSource: true, needsPrompt: false },
  { id: 'variation', label: 'Image Variations', labelBn: 'ছবির ভ্যারিয়েশন', needsSource: true, needsPrompt: false },
  { id: 'local_adjust', label: 'Color & Crop Studio', labelBn: 'কালার ও ফিল্টার স্টুডিও', needsSource: true, needsPrompt: false },
];

export const ImageStudioView: React.FC<ImageStudioViewProps> = ({
  settings,
  initialFileId,
  onOpenMobileSidebar,
}) => {
  const isBn = settings.general.language !== 'en';
  const [tool, setTool] = useState<ImageTool>('generate');
  const [prompt, setPrompt] = useState('');
  const [model, setModel] = useState(settings.image.defaultModel);
  const [provider, setProvider] = useState<'auto' | 'gemini' | 'bfl' | 'fal' | 'replicate' | 'openai'>('auto');
  const [providerAvail, setProviderAvail] = useState<Record<string, boolean>>({ gemini: true });
  const [aspectRatio, setAspectRatio] = useState(settings.image.aspectRatio);
  const [quality, setQuality] = useState(settings.image.quality);

  const [sourceFileId, setSourceFileId] = useState<string | null>(initialFileId ?? null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(
    initialFileId ? `/api/files/${initialFileId}` : null
  );
  const [activeResult, setActiveResult] = useState<MediaHistoryItem | null>(null);
  const [history, setHistory] = useState<MediaHistoryItem[]>([]);
  const [comparePos, setComparePos] = useState(50);

  // Local FFmpeg studio controls
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(1);
  const [saturation, setSaturation] = useState(1);
  const [sharpen, setSharpen] = useState(true);
  const [grayscale, setGrayscale] = useState(false);
  const [localFormat, setLocalFormat] = useState<'png' | 'jpg' | 'webp'>('png');

  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadHistory = async () => {
    try {
      const res = await apiFetch<{ items: MediaHistoryItem[] }>('/api/images/history');
      setHistory(res.items);
      if (!activeResult && res.items.length > 0) {
        setActiveResult(res.items[0]);
      }
    } catch {
      // ignore initial load error
    }
  };

  useEffect(() => {
    void loadHistory();
    apiFetch<{ providers: Record<string, boolean> }>('/api/providers/status')
      .then((res) => setProviderAvail(res.providers))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (initialFileId) {
      setSourceFileId(initialFileId);
      setSourcePreviewUrl(`/api/files/${initialFileId}`);
      setTool('edit');
    }
  }, [initialFileId]);

  const handleUpload = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadFile(file, 'image');
      setSourceFileId(uploaded.id);
      setSourcePreviewUrl(uploaded.url);
      if (tool === 'generate') setTool('edit');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBn
            ? 'ছবি আপলোড করা যায়নি।'
            : 'Failed to upload image.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleRun = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      if (tool === 'generate') {
        const res = await apiFetch<{ item: MediaHistoryItem }>('/api/images/generate', {
          method: 'POST',
          body: JSON.stringify({ prompt, model, aspectRatio, quality, provider }),
        });
        setActiveResult(res.item);
        setHistory((prev) => [res.item, ...prev]);
      } else if (
        tool === 'local_adjust' ||
        (tool === 'upscale' && (provider === 'auto' || provider === 'gemini'))
      ) {
        const res = await apiFetch<{ item: MediaHistoryItem }>('/api/images/process-local', {
          method: 'POST',
          body: JSON.stringify({
            fileId: sourceFileId,
            operation: tool === 'upscale' ? 'upscale_2x' : 'enhance_local',
            brightness,
            contrast,
            saturation,
            sharpen,
            grayscale,
            format: localFormat,
          }),
        });
        setActiveResult(res.item);
        setHistory((prev) => [res.item, ...prev]);
      } else {
        const res = await apiFetch<{ item: MediaHistoryItem }>('/api/images/edit', {
          method: 'POST',
          body: JSON.stringify({
            fileId: sourceFileId,
            action: tool,
            prompt,
            model,
            provider,
            aspectRatio,
          }),
        });
        setActiveResult(res.item);
        setHistory((prev) => [res.item, ...prev]);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isBn
            ? 'ছবি প্রসেস করা যায়নি।'
            : 'Image processing failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  const activeToolMeta = TOOL_OPTIONS.find((t) => t.id === tool) || TOOL_OPTIONS[0];

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-white text-[#0D0D0D] dark:bg-[#121212] dark:text-[#ECECEC]">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-black/8 px-3 sm:px-4 dark:border-white/8">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="flex h-11 w-11 items-center justify-center rounded-2xl bg-black/[0.04] hover:bg-black/8 active:scale-95 md:hidden dark:bg-white/[0.06] dark:hover:bg-white/12"
            aria-label={isBn ? 'মেনু খুলুন' : 'Open menu'}
          >
            <Menu className="h-5.5 w-5.5 icon-bold" />
          </button>
          <ImageIcon className="h-5.5 w-5.5 text-[#10A37F] icon-bold" />
          <h1 className="font-display text-base font-bold">
            {isBn ? 'ইমেজ স্টুডিও' : 'Image Studio'}
          </h1>
        </div>
        <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-2xl border-2 border-black/12 px-3.5 py-1.5 text-xs font-bold transition hover:bg-black/4 active:scale-95 dark:border-white/15 dark:hover:bg-white/8">
          <Upload className="h-4 w-4 icon-bold" />
          <span>
            {uploading
              ? isBn
                ? 'আপলোড হচ্ছে...'
                : 'Uploading...'
              : isBn
                ? 'ছবি আপলোড'
                : 'Upload Image'}
          </span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void handleUpload(e.target.files?.[0])}
          />
        </label>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Controls */}
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-black/10 bg-[#F9F9F9] p-4 dark:border-white/10 dark:bg-[#191919]">
              <label className="mb-2 block text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                {isBn ? 'স্টুডিও টুল নির্বাচন করুন' : 'Studio Tool'}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {TOOL_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTool(t.id)}
                    className={`rounded-xl px-2.5 py-2 text-left text-xs font-medium transition ${
                      tool === t.id
                        ? 'bg-[#10A37F] text-white'
                        : 'bg-white text-neutral-700 hover:bg-black/5 dark:bg-[#242424] dark:text-neutral-300 dark:hover:bg-white/8'
                    }`}
                  >
                    {isBn ? t.labelBn : t.label}
                  </button>
                ))}
              </div>
            </div>

            {activeToolMeta.needsSource && (
              <div className="rounded-2xl border border-black/10 bg-[#F9F9F9] p-4 dark:border-white/10 dark:bg-[#191919]">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold">{isBn ? 'মূল ছবি' : 'Source Image'}</span>
                  {sourcePreviewUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setSourceFileId(null);
                        setSourcePreviewUrl(null);
                      }}
                      className="text-xs text-neutral-500 hover:underline"
                    >
                      {isBn ? 'সরান' : 'Clear'}
                    </button>
                  )}
                </div>
                {sourcePreviewUrl ? (
                  <img
                    src={sourcePreviewUrl}
                    alt="Source preview"
                    referrerPolicy="no-referrer"
                    className="max-h-48 w-full rounded-xl bg-black/5 object-contain"
                  />
                ) : (
                  <label className="flex h-32 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-black/20 text-xs text-neutral-500 hover:bg-black/3 dark:border-white/20 dark:hover:bg-white/4">
                    <Upload className="mb-1.5 h-5 w-5" />
                    <span>{isBn ? 'এডিট করতে ছবি আপলোড করুন' : 'Click to upload source image'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleUpload(e.target.files?.[0])}
                    />
                  </label>
                )}
              </div>
            )}

            {(activeToolMeta.needsPrompt || tool === 'edit' || tool === 'variation') && (
              <div className="rounded-2xl border border-black/10 bg-[#F9F9F9] p-4 dark:border-white/10 dark:bg-[#191919]">
                <label className="mb-1.5 block text-xs font-semibold">
                  {tool === 'bg_replace'
                    ? isBn
                      ? 'নতুন ব্যাকগ্রাউন্ডের বিবরণ'
                      : 'New Background Description'
                    : tool === 'obj_remove'
                      ? isBn
                        ? 'কোন অংশটি সরাতে চান'
                        : 'Object to Remove'
                      : tool === 'obj_add'
                        ? isBn
                          ? 'কোন বস্তুটি যোগ করতে চান'
                          : 'Object to Add'
                        : isBn
                          ? 'ছবির বর্ণনা / নির্দেশনা'
                          : 'Prompt / Instructions'}
                </label>
                <textarea
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={
                    isBn
                      ? 'কেমন ছবি বা পরিবর্তন চান তা বাংলায় বা ইংরেজিতে পরিষ্কারভাবে লিখুন...'
                      : 'Describe the image or edit clearly...'
                  }
                  className="w-full rounded-xl border border-black/12 bg-white p-3 text-sm outline-none focus:border-[#10A37F] dark:border-white/12 dark:bg-[#242424]"
                />
              </div>
            )}

            {tool === 'local_adjust' && (
              <div className="space-y-3 rounded-2xl border border-black/10 bg-[#F9F9F9] p-4 dark:border-white/10 dark:bg-[#191919]">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <SlidersHorizontal className="h-4 w-4 text-[#10A37F]" />
                  <span>{isBn ? 'রঙ ও ফরম্যাট অ্যাডজাস্টমেন্ট' : 'Local Adjustments & Format'}</span>
                </div>
                <div>
                  <div className="flex justify-between text-xs">
                    <span>{isBn ? 'উজ্জ্বলতা (Brightness)' : 'Brightness'}</span>
                    <span className="font-mono tabular-nums">{brightness.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={-0.5}
                    max={0.5}
                    step={0.05}
                    value={brightness}
                    onChange={(e) => setBrightness(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs">
                    <span>{isBn ? 'কনট্রাস্ট (Contrast)' : 'Contrast'}</span>
                    <span className="font-mono tabular-nums">{contrast.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    value={contrast}
                    onChange={(e) => setContrast(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs">
                    <span>{isBn ? 'রঙের গভীরতা (Saturation)' : 'Saturation'}</span>
                    <span className="font-mono tabular-nums">{saturation.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2.0}
                    step={0.05}
                    value={saturation}
                    onChange={(e) => setSaturation(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={sharpen}
                      onChange={(e) => setSharpen(e.target.checked)}
                    />
                    <span>{isBn ? 'শার্প' : 'Sharpen'}</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={grayscale}
                      onChange={(e) => setGrayscale(e.target.checked)}
                    />
                    <span>{isBn ? 'সাদা-কালো' : 'Grayscale'}</span>
                  </label>
                  <select
                    value={localFormat}
                    onChange={(e) => setLocalFormat(e.target.value as 'png' | 'jpg' | 'webp')}
                    className="ml-auto rounded-lg border border-black/12 bg-white px-2 py-1 text-xs dark:border-white/15 dark:bg-[#242424]"
                  >
                    <option value="png">PNG</option>
                    <option value="jpg">JPG</option>
                    <option value="webp">WEBP</option>
                  </select>
                </div>
              </div>
            )}

            {tool !== 'local_adjust' && (
              <div className="space-y-3 rounded-2xl border border-black/10 bg-[#F9F9F9] p-3.5 text-xs dark:border-white/10 dark:bg-[#191919]">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-neutral-500">
                    {isBn ? 'AI মডেল ইঞ্জিন (Provider)' : 'AI Provider Engine'}
                  </label>
                  <select
                    value={provider}
                    onChange={(e) =>
                      setProvider(
                        e.target.value as 'auto' | 'gemini' | 'bfl' | 'fal' | 'replicate' | 'openai'
                      )
                    }
                    className="w-full rounded-lg border border-black/10 bg-white px-2.5 py-1.5 dark:border-white/12 dark:bg-[#242424]"
                  >
                    <option value="auto">
                      {isBn ? 'অটো (স্মার্ট রাউটিং)' : 'Auto (Smart Best Engine)'}
                    </option>
                    <option value="gemini">Mafia AI (Gemini){providerAvail.gemini ? ' ✓' : ''}</option>
                    <option value="bfl">FLUX Pro (BFL){providerAvail.bfl ? ' ✓' : ' · Secret'}</option>
                    <option value="fal">Fal.ai (BiRefNet / FLUX){providerAvail.fal ? ' ✓' : ' · Secret'}</option>
                    <option value="replicate">Replicate (FLUX / Real-ESRGAN){providerAvail.replicate ? ' ✓' : ' · Secret'}</option>
                    <option value="openai">OpenAI Image{providerAvail.openai ? ' ✓' : ' · Secret'}</option>
                  </select>
                </div>

                {tool !== 'upscale' && (
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-neutral-500">
                        {isBn ? 'ইঞ্জিন মোড' : 'Studio Mode'}
                      </label>
                      <select
                        value={model}
                        onChange={(e) =>
                          setModel(e.target.value as 'gemini-3.1-flash-lite-image' | 'gemini-nano-banana-2.1')
                        }
                        className="w-full rounded-lg border border-black/10 bg-white px-2 py-1.5 dark:border-white/12 dark:bg-[#242424]"
                      >
                        <option value="gemini-3.1-flash-lite-image">
                          {isBn ? 'Mafia ফাস্ট' : 'Mafia Fast'}
                        </option>
                        <option value="gemini-nano-banana-2.1">
                          {isBn ? 'Mafia আল্ট্রা' : 'Mafia Ultra'}
                        </option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-neutral-500">
                        {isBn ? 'অনুপাত' : 'Aspect'}
                      </label>
                      <select
                        value={aspectRatio}
                        onChange={(e) =>
                          setAspectRatio(e.target.value as UserSettings['image']['aspectRatio'])
                        }
                        className="w-full rounded-lg border border-black/10 bg-white px-2 py-1.5 dark:border-white/12 dark:bg-[#242424]"
                      >
                        <option value="1:1">1:1</option>
                        <option value="16:9">16:9</option>
                        <option value="9:16">9:16</option>
                        <option value="4:3">4:3</option>
                        <option value="3:4">3:4</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-neutral-500">
                        {isBn ? 'মান' : 'Quality'}
                      </label>
                      <select
                        value={quality}
                        onChange={(e) =>
                          setQuality(e.target.value as UserSettings['image']['quality'])
                        }
                        className="w-full rounded-lg border border-black/10 bg-white px-2 py-1.5 dark:border-white/12 dark:bg-[#242424]"
                      >
                        <option value="1K">1K</option>
                        <option value="2K">2K</option>
                        <option value="4K">4K</option>
                      </select>
                    </div>
                  </div>
                )}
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

            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={
                loading ||
                (activeToolMeta.needsSource && !sourceFileId) ||
                (activeToolMeta.needsPrompt && !prompt.trim())
              }
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#10A37F] py-2.5 text-sm font-semibold text-white transition hover:bg-[#0E9272] disabled:opacity-40"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              <span>
                {loading
                  ? isBn
                    ? 'প্রসেস হচ্ছে...'
                    : 'Processing...'
                  : isBn
                    ? activeToolMeta.labelBn
                    : activeToolMeta.label}
              </span>
            </button>
          </div>

          {/* Right Preview & Before/After */}
          <div className="space-y-6 lg:col-span-7">
            <div className="rounded-2xl border border-black/10 bg-[#F9F9F9] p-4 dark:border-white/10 dark:bg-[#191919]">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Layers className="h-4 w-4 text-[#10A37F]" />
                  <span>
                    {activeResult?.inputUrl && activeResult?.outputUrl
                      ? isBn
                        ? 'আগে ও পরের প্রিভিউ'
                        : 'Before / After Preview'
                      : isBn
                        ? 'তৈরি করা ছবির প্রিভিউ'
                        : 'Output Preview'}
                  </span>
                </div>
                {activeResult?.outputUrl && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (activeResult.outputFileId) {
                          setSourceFileId(activeResult.outputFileId);
                          setSourcePreviewUrl(activeResult.outputUrl);
                          setTool('edit');
                        }
                      }}
                      className="rounded-lg border border-black/12 px-2.5 py-1 text-xs font-medium hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/8"
                    >
                      {isBn ? 'এটি এডিট করুন' : 'Use as Source'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void downloadAuthedFile(
                          `${activeResult.outputUrl}?download=1`,
                          `mafia-image-${activeResult.id}.png`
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
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#10A37F] px-3 py-1 text-xs font-medium text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{isBn ? 'ডাউনলোড' : 'Download'}</span>
                    </button>
                  </div>
                )}
              </div>

              {activeResult?.outputUrl ? (
                activeResult.inputUrl ? (
                  <div>
                    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black/5">
                      <img
                        src={activeResult.outputUrl}
                        alt="After"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-contain"
                      />
                      <div
                        className="absolute inset-0 overflow-hidden"
                        style={{ clipPath: `inset(0 ${100 - comparePos}% 0 0)` }}
                      >
                        <img
                          src={activeResult.inputUrl}
                          alt="Before"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-contain"
                        />
                      </div>
                      <div
                        className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[#10A37F]"
                        style={{ left: `${comparePos}%` }}
                      />
                    </div>
                    <div className="mt-2 flex items-center gap-3 text-xs text-neutral-500">
                      <span>{isBn ? 'আগে' : 'Before'}</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={comparePos}
                        onChange={(e) => setComparePos(Number(e.target.value))}
                        className="flex-1"
                        aria-label="Before and after comparison slider"
                      />
                      <span>{isBn ? 'পরে' : 'After'}</span>
                    </div>
                  </div>
                ) : (
                  <img
                    src={activeResult.outputUrl}
                    alt={activeResult.prompt}
                    referrerPolicy="no-referrer"
                    className="max-h-[420px] w-full rounded-xl bg-black/5 object-contain"
                  />
                )
              ) : (
                <div className="flex h-72 flex-col items-center justify-center rounded-xl border border-dashed border-black/15 text-center text-xs text-neutral-400 dark:border-white/15">
                  <Wand2 className="mb-2 h-6 w-6 opacity-60" />
                  <p>
                    {isBn
                      ? 'তৈরি বা এডিট করা ছবি এখানে প্রিভিউ হিসেবে দেখা যাবে।'
                      : 'Generated or edited images appear here with Before/After comparison.'}
                  </p>
                </div>
              )}
            </div>

            {/* Image History */}
            <div>
              <h2 className="mb-3 text-sm font-semibold">
                {isBn ? 'ছবির ইতিহাস' : 'Image History'}
              </h2>
              {history.length === 0 ? (
                <p className="text-xs text-neutral-400">
                  {isBn ? 'এখনো কোনো ছবি তৈরি করা হয়নি।' : 'No images processed yet.'}
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {history.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveResult(item)}
                      className={`group overflow-hidden rounded-xl border text-left transition ${
                        activeResult?.id === item.id
                          ? 'border-[#10A37F]'
                          : 'border-black/10 dark:border-white/10'
                      }`}
                    >
                      {item.outputUrl && (
                        <img
                          src={item.outputUrl}
                          alt={item.prompt}
                          referrerPolicy="no-referrer"
                          className="aspect-square w-full object-cover"
                        />
                      )}
                      <div className="p-2">
                        <div className="text-[11px] font-semibold capitalize">
                          {item.action.replace('_', ' ')}
                        </div>
                        <div className="truncate text-[11px] text-neutral-500">{item.prompt}</div>
                      </div>
                    </button>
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
