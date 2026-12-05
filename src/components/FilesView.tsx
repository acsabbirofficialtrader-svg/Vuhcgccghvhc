import React, { useEffect, useState } from 'react';
import {
  Download,
  FileAudio,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Menu,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, downloadAuthedFile, formatBytes, formatUserTimestamp, uploadFile } from '../lib/api';
import type { FileItem, UserSettings } from '../types';

interface FilesViewProps {
  settings: UserSettings;
  onOpenMobileSidebar: () => void;
  onOpenInImageStudio: (fileId: string) => void;
  onOpenInVideoStudio: (fileId: string) => void;
}

export const FilesView: React.FC<FilesViewProps> = ({
  settings,
  onOpenMobileSidebar,
  onOpenInImageStudio,
  onOpenInVideoStudio,
}) => {
  const isBn = settings.general.language !== 'en';
  const [files, setFiles] = useState<FileItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'image' | 'video' | 'audio' | 'document'>('all');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadFiles = async (cat = filter) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ files: FileItem[] }>(`/api/files?category=${cat}`);
      setFiles(res.files);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load files.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFiles(filter);
  }, [filter]);

  const handleUpload = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setUploading(true);
    setErrorMsg('');
    try {
      for (const f of Array.from(list)) {
        await uploadFile(f);
      }
      await loadFiles(filter);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg('');
    try {
      await apiFetch(`/api/files/${id}`, { method: 'DELETE' });
      setFiles((prev) => prev.filter((f) => f.id !== id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete file.');
    }
  };

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-white text-[#0D0D0D] dark:bg-[#212121] dark:text-[#ECECEC]">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-black/8 px-3 sm:px-4 dark:border-white/8">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="flex h-11 w-11 items-center justify-center rounded-2xl bg-black/[0.04] hover:bg-black/8 active:scale-95 md:hidden dark:bg-white/[0.06] dark:hover:bg-white/12"
            aria-label="Open menu"
          >
            <Menu className="h-5.5 w-5.5 icon-bold" />
          </button>
          <FolderOpen className="h-5.5 w-5.5 text-[#10A37F] icon-bold" />
          <h1 className="font-display text-base font-bold">{isBn ? 'ফাইলসমূহ' : 'Files'}</h1>
        </div>

        <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-2xl bg-[#0D0D0D] px-3.5 py-1.5 text-xs font-bold text-white active:scale-95 dark:bg-[#ECECEC] dark:text-[#0D0D0D]">
          <Upload className="h-4 w-4 icon-bold" />
          <span>
            {uploading
              ? isBn
                ? 'আপলোড হচ্ছে...'
                : 'Uploading...'
              : isBn
                ? 'ফাইল আপলোড'
                : 'Upload Files'}
          </span>
          <input
            type="file"
            multiple
            className="hidden"
            onChange={(e) => void handleUpload(e.target.files)}
          />
        </label>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-5xl space-y-5">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'image', 'video', 'audio', 'document'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilter(cat)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-medium capitalize transition ${
                  filter === cat
                    ? 'bg-[#0D0D0D] text-white dark:bg-[#ECECEC] dark:text-[#0D0D0D]'
                    : 'bg-black/5 text-neutral-600 hover:bg-black/8 dark:bg-white/6 dark:text-neutral-300'
                }`}
              >
                {cat === 'all'
                  ? isBn
                    ? 'সব'
                    : 'All'
                  : cat === 'image'
                    ? isBn
                      ? 'ছবি'
                      : 'Images'
                    : cat === 'video'
                      ? isBn
                        ? 'ভিডিও'
                        : 'Videos'
                      : cat === 'audio'
                        ? isBn
                          ? 'অডিও'
                          : 'Audio'
                        : isBn
                          ? 'ডকুমেন্ট'
                          : 'Documents'}
              </button>
            ))}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-xs text-neutral-400">
              {isBn ? 'ফাইল লোড হচ্ছে...' : 'Loading files...'}
            </div>
          ) : files.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-black/15 py-16 text-center text-xs text-neutral-400 dark:border-white/15">
              {isBn ? 'এই ক্যাটাগরিতে এখনো কোনো ফাইল নেই।' : 'No files uploaded in this category yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {files.map((file) => (
                <div
                  key={file.id}
                  className="flex flex-col justify-between rounded-2xl border border-black/10 bg-[#F9F9F9] p-3.5 dark:border-white/10 dark:bg-[#171717]"
                >
                  <div>
                    {file.category === 'image' ? (
                      <img
                        src={file.url}
                        alt={file.name}
                        referrerPolicy="no-referrer"
                        className="mb-3 h-36 w-full rounded-xl object-cover bg-black/5"
                      />
                    ) : file.category === 'video' ? (
                      <video
                        src={file.url}
                        controls
                        className="mb-3 h-36 w-full rounded-xl bg-black"
                      />
                    ) : (
                      <div className="mb-3 flex h-24 items-center justify-center rounded-xl bg-black/5 dark:bg-white/5">
                        {file.category === 'audio' ? (
                          <FileAudio className="h-7 w-7 text-[#10A37F]" />
                        ) : (
                          <FileText className="h-7 w-7 text-neutral-500" />
                        )}
                      </div>
                    )}

                    <div className="truncate text-sm font-medium">{file.name}</div>
                    <div className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
                      {formatBytes(file.sizeBytes)} · {formatUserTimestamp(file.createdAt, settings)}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {file.category === 'image' && (
                      <button
                        type="button"
                        onClick={() => onOpenInImageStudio(file.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-black/12 px-2 py-1 text-[11px] font-medium hover:bg-black/5 dark:border-white/15"
                      >
                        <ImageIcon className="h-3 w-3" /> {isBn ? 'এডিট' : 'Edit'}
                      </button>
                    )}
                    {file.category === 'video' && (
                      <button
                        type="button"
                        onClick={() => onOpenInVideoStudio(file.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-black/12 px-2 py-1 text-[11px] font-medium hover:bg-black/5 dark:border-white/15"
                      >
                        <Film className="h-3 w-3" /> {isBn ? 'এডিট' : 'Edit'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void downloadAuthedFile(`${file.url}?download=1`, file.name).catch((err) =>
                          setErrorMsg(err instanceof Error ? err.message : 'Download failed.')
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-black/12 px-2 py-1 text-[11px] font-medium hover:bg-black/5 dark:border-white/15"
                    >
                      <Download className="h-3 w-3" /> {isBn ? 'ডাউনলোড' : 'Download'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(file.id)}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-red-600 hover:bg-red-500/10 dark:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
