import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { Check, Copy, Eye, Monitor, Smartphone, X } from 'lucide-react';

interface MarkdownMessageProps {
  content: string;
  showCodeLineNumbers?: boolean;
}

function isSafeUrl(href?: string): boolean {
  if (!href) return false;
  try {
    const u = new URL(href, window.location.origin);
    return u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'mailto:';
  } catch {
    return false;
  }
}

function isPreviewableCode(language: string, code: string): boolean {
  const lang = language.toLowerCase();
  if (lang === 'html' || lang === 'htm' || lang === 'svg') return true;
  const trimmed = code.trim().toLowerCase();
  return (
    trimmed.startsWith('<!doctype html') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<svg')
  );
}

function wrapPreviewHtml(language: string, code: string): string {
  const trimmed = code.trim();
  const storageShim = `<script>(function(){try{window.localStorage.getItem('__t');}catch(e){var m={};var s={getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null;},setItem:function(k,v){m[String(k)]=String(v);},removeItem:function(k){delete m[String(k)];},clear:function(){m={};}};try{Object.defineProperty(window,'localStorage',{value:s});}catch(_){}}})();</script>`;

  if (language.toLowerCase() === 'svg' || trimmed.toLowerCase().startsWith('<svg')) {
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${storageShim}<style>html,body{margin:0;min-height:100%;display:flex;align-items:center;justify-content:center;background:#fff;padding:16px;box-sizing:border-box;}</style></head><body>${trimmed}</body></html>`;
  }

  if (/<html[\s>]/i.test(trimmed) || /<!doctype\s+html/i.test(trimmed)) {
    if (/<head[^>]*>/i.test(trimmed)) {
      return trimmed.replace(/<head[^>]*>/i, (m) => `${m}\n${storageShim}`);
    }
    return `${storageShim}\n${trimmed}`;
  }

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${storageShim}<style>body{font-family:system-ui,-apple-system,sans-serif;margin:0;padding:16px;background:#fff;color:#111;}</style></head><body>${trimmed}</body></html>`;
}

export const MarkdownMessage: React.FC<MarkdownMessageProps> = ({
  content,
  showCodeLineNumbers = false,
}) => {
  return (
    <div className="sweetex-prose min-w-0 max-w-full overflow-hidden break-words [overflow-wrap:anywhere] text-[15px] text-[#0D0D0D] dark:text-[#ECECEC]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          a({ href, children, ...props }) {
            if (!isSafeUrl(href)) {
              return <span className="underline">{children}</span>;
            }
            return (
              <a href={href} target="_blank" rel="noopener noreferrer" className="break-all" {...props}>
                {children}
              </a>
            );
          },
          table({ children, ...props }) {
            return (
              <div className="my-3 w-full max-w-full overflow-x-auto rounded-lg border border-black/10 dark:border-white/10">
                <table className="m-0 w-full" {...props}>
                  {children}
                </table>
              </div>
            );
          },
          pre({ children }) {
            return <>{children}</>;
          },
          code({ className, children, ...props }) {
            const match = /language-([\w-]+)/.exec(className || '');
            const codeText = String(children).replace(/\n$/, '');
            const isBlock = Boolean(match) || codeText.includes('\n');

            if (!isBlock) {
              return (
                <code
                  className="break-all rounded bg-black/6 px-1.5 py-0.5 font-mono text-[13px] dark:bg-white/10"
                  {...props}
                >
                  {children}
                </code>
              );
            }

            return (
              <CodeBlock
                language={match?.[1] || 'text'}
                code={codeText}
                showLineNumbers={showCodeLineNumbers}
              />
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};

const CodeBlock: React.FC<{
  language: string;
  code: string;
  showLineNumbers: boolean;
}> = ({ language, code, showLineNumbers }) => {
  const [copied, setCopied] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  const canLivePreview = useMemo(() => isPreviewableCode(language, code), [language, code]);
  const previewSrcDoc = useMemo(
    () => (previewOpen && canLivePreview ? wrapPreviewHtml(language, code) : ''),
    [previewOpen, canLivePreview, language, code]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const lines = code.split('\n');

  return (
    <>
      <div className="my-3 w-full max-w-full overflow-hidden rounded-xl border border-black/10 bg-[#F7F7F8] dark:border-white/10 dark:bg-[#171717]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/8 px-3 py-2 text-xs text-neutral-600 dark:border-white/10 dark:text-neutral-400">
          <span className="font-mono font-medium lowercase">{language}</span>
          <div className="flex items-center gap-1.5">
            {canLivePreview && (
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="inline-flex items-center gap-1 rounded-md bg-[#10A37F] px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-[#0D8A6B]"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>লাইভ প্রিভিউ</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-neutral-600 transition-colors hover:bg-black/5 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-white/10 dark:hover:text-white"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#10A37F]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
        <div className="w-full max-w-full overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed">
          <pre className="m-0">
            {showLineNumbers
              ? lines.map((line, i) => (
                  <div key={i} className="table-row">
                    <span className="table-cell select-none pr-4 text-right text-neutral-400 tabular-nums dark:text-neutral-600">
                      {i + 1}
                    </span>
                    <span className="table-cell whitespace-pre">{line}</span>
                  </div>
                ))
              : code}
          </pre>
        </div>
      </div>

      {previewOpen && canLivePreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2.5 backdrop-blur-xs sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Live Code Preview"
        >
          <div className="flex h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-black/15 bg-white shadow-2xl dark:border-white/15 dark:bg-[#191919]">
            <div className="flex items-center justify-between gap-2 border-b border-black/10 px-3.5 py-2.5 dark:border-white/10">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0D0D0D] dark:text-white">
                <Eye className="h-4 w-4 text-[#10A37F]" />
                <span>লাইভ প্রিভিউ (Live Preview)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewDevice('desktop')}
                  className={`flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition ${
                    previewDevice === 'desktop'
                      ? 'bg-[#10A37F] text-white'
                      : 'text-neutral-600 hover:bg-black/5 dark:text-neutral-300 dark:hover:bg-white/10'
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Desktop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('mobile')}
                  className={`flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition ${
                    previewDevice === 'mobile'
                      ? 'bg-[#10A37F] text-white'
                      : 'text-neutral-600 hover:bg-black/5 dark:text-neutral-300 dark:hover:bg-white/10'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Mobile</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-black/6 dark:hover:bg-white/10"
                  aria-label="Close live preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#F1F5F9] p-2 sm:p-4 dark:bg-[#111]">
              <div
                className={`h-full overflow-hidden border border-black/15 bg-white shadow-md transition-all ${
                  previewDevice === 'mobile'
                    ? 'w-[390px] max-w-full rounded-[28px] border-[6px] border-neutral-900'
                    : 'w-full rounded-xl'
                }`}
              >
                <iframe
                  title="Live Code Preview Sandbox"
                  sandbox="allow-scripts allow-forms allow-modals"
                  srcDoc={previewSrcDoc}
                  className="h-full w-full bg-white"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
