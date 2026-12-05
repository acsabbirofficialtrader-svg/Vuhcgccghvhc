import type { BuilderFile } from '../types';

function cleanPath(p: string): string {
  return p
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter((s) => s && s !== '.' && s !== '..')
    .join('/');
}

export function bundleFilesForClientPreview(
  files: BuilderFile[],
  preferredEntry = 'index.html',
  options?: {
    initialRuntimeData?: Record<string, string>;
    standalone?: boolean;
  }
): string {
  const byPath = new Map<string, BuilderFile>();
  for (const f of files) {
    byPath.set(cleanPath(f.path), f);
  }

  const entryFile =
    byPath.get(cleanPath(preferredEntry)) ||
    byPath.get('index.html') ||
    byPath.get('preview/index.html') ||
    byPath.get('public/index.html') ||
    files.find((f) => f.path.toLowerCase().endsWith('.html'));

  if (!entryFile) {
    return `<!doctype html>
<html lang="bn">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Live Preview</title></head>
<body style="font-family:system-ui,sans-serif;padding:32px;background:#f8fafc;color:#0f172a;">
  <div style="max-width:520px;margin:40px auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;">
    <h2 style="margin:0 0 8px;">HTML প্রিভিউ ফাইল পাওয়া যায়নি</h2>
    <p style="margin:0;color:#475569;font-size:14px;">Code এডিটর থেকে সোর্স কোড দেখুন অথবা AI-কে একটি প্রিভিউ যোগ করতে বলুন।</p>
  </div>
</body></html>`;
  }

  let html = entryFile.content;
  const entryDir = entryFile.path.includes('/') ? entryFile.path.slice(0, entryFile.path.lastIndexOf('/') + 1) : '';

  const findLinkedFile = (href: string): BuilderFile | undefined => {
    const clean = href.replace(/^\.\//, '').replace(/^\//, '').split('?')[0].split('#')[0];
    return byPath.get(clean) || byPath.get(`${entryDir}${clean}`) || files.find((f) => f.path.endsWith(`/${clean}`));
  };

  const inlinedCss = new Set<string>();
  html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi, (full, href) => {
    if (/^https?:\/\//i.test(href)) return full;
    const match = findLinkedFile(href);
    if (!match) return full;
    inlinedCss.add(match.path);
    return `<style data-source="${match.path}">\n${match.content}\n</style>`;
  });

  html = html.replace(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']stylesheet["'][^>]*>/gi, (full, href) => {
    if (/^https?:\/\//i.test(href)) return full;
    const match = findLinkedFile(href);
    if (!match) return full;
    inlinedCss.add(match.path);
    return `<style data-source="${match.path}">\n${match.content}\n</style>`;
  });

  const inlinedJs = new Set<string>();
  html = html.replace(/<script\b([^>]*)src=["']([^"']+)["']([^>]*)><\/script>/gi, (full, pre, src, post) => {
    if (/^https?:\/\//i.test(src)) return full;
    const match = findLinkedFile(src);
    if (!match) return full;
    inlinedJs.add(match.path);
    const attrs = `${pre} ${post}`.replace(/\btype=["']module["']/gi, '').trim();
    return `<script ${attrs} data-source="${match.path}">\n${match.content.replace(/<\/script>/gi, '<\\/script>')}\n</script>`;
  });

  const isAndroidPreview = entryFile.path === 'android_preview.html';
  const extraCss = files
    .filter(
      (f) =>
        f.path.endsWith('.css') &&
        !inlinedCss.has(f.path) &&
        !f.path.startsWith('android/') &&
        (!isAndroidPreview || f.path.startsWith('android'))
    )
    .map((f) => `<style data-source="${f.path}">\n${f.content}\n</style>`)
    .join('\n');

  const extraJs = files
    .filter(
      (f) =>
        !inlinedJs.has(f.path) &&
        (isAndroidPreview
          ? f.path === 'android_preview.js'
          : f.path === 'app.js' || f.path === 'main.js' || f.path === 'script.js' || f.path === 'preview/app.js')
    )
    .map((f) => `<script data-source="${f.path}">\n${f.content.replace(/<\/script>/gi, '<\\/script>')}\n</script>`)
    .join('\n');

  if (extraCss) {
    html = html.includes('</head>') ? html.replace('</head>', `${extraCss}\n</head>`) : `${extraCss}\n${html}`;
  }
  if (extraJs) {
    html = html.includes('</body>') ? html.replace('</body>', `${extraJs}\n</body>`) : `${html}\n${extraJs}`;
  }

  const seedJson = JSON.stringify(options?.initialRuntimeData || {}).replace(/</g, '\\u003c');
  const isStandalone = Boolean(options?.standalone);

  const headShim = isStandalone
    ? `<script>
(function(){
  var __seed = ${seedJson};
  var __wnPrefix = '__MAFIA_APP_STATE__:';
  var loadWinData = function(){
    var d = Object.create(null);
    if (__seed && typeof __seed === 'object') {
      Object.keys(__seed).forEach(function(k){ if (typeof __seed[k] === 'string') d[k] = __seed[k]; });
    }
    try {
      if (typeof window.name === 'string' && window.name.indexOf(__wnPrefix) === 0) {
        var parsed = JSON.parse(window.name.slice(__wnPrefix.length));
        if (parsed && typeof parsed === 'object') {
          Object.keys(parsed).forEach(function(k){ if (typeof parsed[k] === 'string') d[k] = parsed[k]; });
        }
      }
    } catch(_){}
    return d;
  };
  var saveWinData = function(d){
    try {
      var copy = {};
      Object.keys(d).forEach(function(k){ copy[k] = d[k]; });
      window.name = __wnPrefix + JSON.stringify(copy);
    } catch(_){}
  };
  try {
    var _n = window.localStorage;
    _n.setItem('__sb_test','1');
    _n.removeItem('__sb_test');
    if (__seed && typeof __seed === 'object') {
      Object.keys(__seed).forEach(function(k){
        if (typeof __seed[k] === 'string' && _n.getItem(k) === null) _n.setItem(k, __seed[k]);
      });
    }
  } catch (_err) {
    var mkPubStore = function(persist){
      var d = persist ? loadWinData() : Object.create(null);
      return {
        get length(){ return Object.keys(d).length; },
        key: function(i){ return Object.keys(d)[i] || null; },
        getItem: function(k){ return Object.prototype.hasOwnProperty.call(d, String(k)) ? d[String(k)] : null; },
        setItem: function(k, v){ d[String(k)] = String(v); if (persist) saveWinData(d); },
        removeItem: function(k){ delete d[String(k)]; if (persist) saveWinData(d); },
        clear: function(){ d = Object.create(null); if (persist) saveWinData(d); }
      };
    };
    try {
      Object.defineProperty(window, 'localStorage', { value: mkPubStore(true), configurable: true });
      Object.defineProperty(window, 'sessionStorage', { value: mkPubStore(false), configurable: true });
    } catch(_e2) {}
  }
  window.alert = function(msg){
    try {
      var box = document.getElementById('__mafia_toast');
      if (!box) {
        box = document.createElement('div');
        box.id = '__mafia_toast';
        box.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#0f172a;color:#fff;padding:10px 18px;border-radius:12px;font:600 13px/1.4 system-ui,sans-serif;z-index:2147483647;box-shadow:0 8px 24px rgba(0,0,0,.22);max-width:90vw;text-align:center;';
        document.body && document.body.appendChild(box);
      }
      box.textContent = String(msg || '');
      box.style.display = 'block';
      clearTimeout(box.__t);
      box.__t = setTimeout(function(){ box.style.display = 'none'; }, 2800);
    } catch(_){}
  };
})();
</script>`
    : `<script>
(function(){
  var __seed = ${seedJson};
  var __data = Object.create(null);
  try {
    if (__seed && typeof __seed === 'object') {
      Object.keys(__seed).forEach(function(k){
        if (typeof __seed[k] === 'string') __data[k] = __seed[k];
      });
    }
  } catch(_){}

  var syncTimer = null;
  var emitSync = function(){
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function(){
      try {
        var copy = {};
        Object.keys(__data).forEach(function(k){ copy[k] = __data[k]; });
        window.parent.postMessage({ type: 'mafia-app-storage-sync', data: copy }, '*');
      } catch(_){}
    }, 180);
  };

  var mkStore = function(persist){
    return {
      get length(){ return Object.keys(__data).length; },
      key: function(i){ return Object.keys(__data)[i] || null; },
      getItem: function(k){ return Object.prototype.hasOwnProperty.call(__data, String(k)) ? __data[String(k)] : null; },
      setItem: function(k, v){ __data[String(k)] = String(v); if (persist) emitSync(); },
      removeItem: function(k){ delete __data[String(k)]; if (persist) emitSync(); },
      clear: function(){ __data = Object.create(null); if (persist) emitSync(); }
    };
  };

  try {
    var _native = window.localStorage;
    _native.setItem('__sb_test','1');
    _native.removeItem('__sb_test');
    Object.keys(__data).forEach(function(k){
      if (_native.getItem(k) === null) _native.setItem(k, __data[k]);
    });
  } catch (_err) {
    try {
      Object.defineProperty(window, 'localStorage', { value: mkStore(true), configurable: true });
      Object.defineProperty(window, 'sessionStorage', { value: mkStore(false), configurable: true });
    } catch (_e2) {}
  }

  window.alert = function(msg){
    try {
      var box = document.getElementById('__mafia_toast');
      if (!box) {
        box = document.createElement('div');
        box.id = '__mafia_toast';
        box.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#0f172a;color:#fff;padding:10px 18px;border-radius:12px;font:600 13px/1.4 system-ui,sans-serif;z-index:2147483647;box-shadow:0 8px 24px rgba(0,0,0,.22);max-width:90vw;text-align:center;';
        document.body && document.body.appendChild(box);
      }
      box.textContent = String(msg || '');
      box.style.display = 'block';
      clearTimeout(box.__t);
      box.__t = setTimeout(function(){ box.style.display = 'none'; }, 2800);
    } catch(_){}
  };

  // Track real in-app tab/view navigation history so Android Back behaves authentically
  var __mafiaNavStack = [];
  var __replayingBack = false;
  var __currentNavEl = null;
  document.addEventListener('click', function(ev){
    if (__replayingBack) return;
    var target = ev.target && ev.target.closest ? ev.target.closest('[data-tab], [data-view], [data-page], [data-screen], nav button, .bottom-nav button, a[href^="#"]') : null;
    if (!target) return;
    if (__currentNavEl && __currentNavEl !== target && document.contains(__currentNavEl)) {
      __mafiaNavStack.push(__currentNavEl);
      if (__mafiaNavStack.length > 20) __mafiaNavStack.shift();
    }
    __currentNavEl = target;
  }, true);

  window.addEventListener('message', function(ev){
    if (!ev || !ev.data || typeof ev.data !== 'object') return;
    if (ev.data.type === 'mafia-phone-back') {
      if (typeof window.__mafiaAppBack === 'function') {
        try { if (window.__mafiaAppBack() === true) return; } catch(_){}
      }
      var modalClose = document.querySelector('.modal.open [data-close], .modal.active [data-close], [role="dialog"]:not(.hidden) [data-close], [role="dialog"]:not(.hidden) button[aria-label="Close"], .drawer.open [data-close], [data-close]:not([hidden])');
      if (modalClose && modalClose.offsetParent !== null && typeof modalClose.click === 'function') {
        modalClose.click();
        return;
      }
      var visibleOverlay = document.querySelector('.modal.open, .modal.active, .drawer.open, [role="dialog"]:not(.hidden):not([hidden])');
      if (visibleOverlay && visibleOverlay.offsetParent !== null) {
        visibleOverlay.classList.remove('open', 'active');
        visibleOverlay.classList.add('hidden');
        return;
      }
      while (__mafiaNavStack.length > 0) {
        var prevEl = __mafiaNavStack.pop();
        if (prevEl && document.contains(prevEl) && typeof prevEl.click === 'function') {
          __replayingBack = true;
          __currentNavEl = prevEl;
          try { prevEl.click(); } catch(_){}
          setTimeout(function(){ __replayingBack = false; }, 50);
          return;
        }
      }
      if (window.scrollY > 120) {
        try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch(_){}
        return;
      }
      try { window.parent.postMessage({ type: 'mafia-phone-exit-to-home' }, '*'); } catch(_){}
    } else if (ev.data.type === 'mafia-phone-home') {
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch(_){}
    }
  });

  window.addEventListener('error', function(e){
    try { window.parent.postMessage({ type: 'mafia-preview-error', message: e.message || 'Runtime error' }, '*'); } catch(_){}
  });
  window.addEventListener('unhandledrejection', function(e){
    try { window.parent.postMessage({ type: 'mafia-preview-error', message: String(e.reason && e.reason.message || e.reason || 'Promise error') }, '*'); } catch(_){}
  });
})();
</script>`;

  html = html.includes('<head>') ? html.replace('<head>', `<head>\n${headShim}`) : `${headShim}\n${html}`;
  return html;
}
