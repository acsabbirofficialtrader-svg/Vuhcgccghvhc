import React from 'react';
import type { BuiltinAppId, BuiltinAppMeta } from './androidTypes';

export const BUILTIN_APPS_META: BuiltinAppMeta[] = [
  { id: 'phone', nameBn: 'ফোন', nameEn: 'Phone', category: 'system', dockDefault: true, page: 0 },
  { id: 'messages', nameBn: 'মেসেজ', nameEn: 'Messages', category: 'system', dockDefault: true, page: 0 },
  { id: 'chrome', nameBn: 'Chrome', nameEn: 'Chrome', category: 'google', dockDefault: true, page: 0 },
  { id: 'camera', nameBn: 'ক্যামেরা', nameEn: 'Camera', category: 'media', dockDefault: true, page: 0 },

  { id: 'google', nameBn: 'Google', nameEn: 'Google', category: 'google', page: 0 },
  { id: 'gmail', nameBn: 'Gmail', nameEn: 'Gmail', category: 'google', page: 0 },
  { id: 'maps', nameBn: 'Maps', nameEn: 'Maps', category: 'google', page: 0 },
  { id: 'youtube', nameBn: 'YouTube', nameEn: 'YouTube', category: 'media', page: 0 },
  { id: 'playstore', nameBn: 'Play Store', nameEn: 'Play Store', category: 'google', page: 0 },
  { id: 'gallery', nameBn: 'গ্যালারি', nameEn: 'Gallery', category: 'media', page: 0 },
  { id: 'settings', nameBn: 'সেটিংস', nameEn: 'Settings', category: 'system', page: 0 },
  { id: 'files', nameBn: 'ফাইলস', nameEn: 'Files', category: 'utility', page: 0 },

  { id: 'calculator', nameBn: 'ক্যালকুলেটর', nameEn: 'Calculator', category: 'utility', page: 1 },
  { id: 'calendar', nameBn: 'ক্যালেন্ডার', nameEn: 'Calendar', category: 'utility', page: 1 },
  { id: 'clock', nameBn: 'ঘড়ি', nameEn: 'Clock', category: 'utility', page: 1 },
  { id: 'contacts', nameBn: 'কনট্যাক্টস', nameEn: 'Contacts', category: 'system', page: 1 },
];

export const BUILTIN_APP_MAP: Record<BuiltinAppId, BuiltinAppMeta> = BUILTIN_APPS_META.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<BuiltinAppId, BuiltinAppMeta>
);

export const AndroidAppIcon: React.FC<{
  appId: BuiltinAppId;
  sizeClass?: string;
}> = ({ appId, sizeClass = 'h-12 w-12 rounded-[16px]' }) => {
  switch (appId) {
    case 'youtube':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-white shadow-md ring-1 ring-black/10`}>
          <svg viewBox="0 0 40 40" className="h-8 w-8">
            <rect x="3" y="9" width="34" height="22" rx="7" fill="#FF0000" />
            <polygon points="16.5,14.5 27,20 16.5,25.5" fill="#FFFFFF" />
          </svg>
        </div>
      );

    case 'chrome':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-white shadow-md ring-1 ring-black/10`}>
          <svg viewBox="0 0 40 40" className="h-8 w-8">
            <circle cx="20" cy="20" r="15" fill="#FACC15" />
            <path d="M6.2 13A15 15 0 0 1 33.8 13H20Z" fill="#EA4335" />
            <path d="M6.2 13A15 15 0 0 0 20 35L26.8 23.5H20Z" fill="#34A853" />
            <circle cx="20" cy="20" r="7.4" fill="#FFFFFF" />
            <circle cx="20" cy="20" r="5.5" fill="#1A73E8" />
          </svg>
        </div>
      );

    case 'gmail':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-white shadow-md ring-1 ring-black/10`}>
          <svg viewBox="0 0 40 40" className="h-8 w-8">
            <rect x="4" y="9" width="32" height="22" rx="4" fill="#F8FAFC" />
            <path d="M4 13v16a2 2 0 0 0 2 2h4V18.5L4 13Z" fill="#4285F4" />
            <path d="M36 13v16a2 2 0 0 1-2 2h-4V18.5L36 13Z" fill="#34A853" />
            <path d="M4 13l16 11.5L36 13l-2.5-3.4a2 2 0 0 0-2.6-.3L20 17.5 9.1 9.3a2 2 0 0 0-2.6.3L4 13Z" fill="#EA4335" />
            <path d="M4 13l6 5.5V9.5L4 13Z" fill="#C5221F" />
            <path d="M36 13l-6 5.5V9.5L36 13Z" fill="#FBBC04" />
          </svg>
        </div>
      );

    case 'google':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-white shadow-md ring-1 ring-black/10`}>
          <svg viewBox="0 0 40 40" className="h-8 w-8">
            <path d="M33.5 20.3c0-1-.1-1.9-.3-2.8H20v5.3h7.6a6.5 6.5 0 0 1-2.8 4.3v3.6h4.5c2.7-2.5 4.2-6.1 4.2-10.4Z" fill="#4285F4" />
            <path d="M20 34c3.8 0 7-1.3 9.3-3.4l-4.5-3.5c-1.3.9-2.9 1.4-4.8 1.4-3.7 0-6.9-2.5-8-5.9H7.3v3.7A14 14 0 0 0 20 34Z" fill="#34A853" />
            <path d="M12 22.6a8.4 8.4 0 0 1 0-5.2v-3.7H7.3a14 14 0 0 0 0 12.6l4.7-3.7Z" fill="#FBBC05" />
            <path d="M20 11.5c2.1 0 3.9.7 5.4 2.1l4-4A14 14 0 0 0 7.3 13.7l4.7 3.7c1.1-3.4 4.3-5.9 8-5.9Z" fill="#EA4335" />
          </svg>
        </div>
      );

    case 'maps':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-white shadow-md ring-1 ring-black/10`}>
          <svg viewBox="0 0 40 40" className="h-8 w-8">
            <path d="M20 5a11 11 0 0 0-11 11c0 7.9 11 19 11 19s11-11.1 11-19A11 11 0 0 0 20 5Z" fill="#34A853" />
            <path d="M20 5a11 11 0 0 0-10.5 7.7L20 22.8l7.9-14.2A11 11 0 0 0 20 5Z" fill="#EA4335" />
            <path d="M27.9 8.6 20 22.8l-6.1 6.2C17.2 32.8 20 35 20 35s11-11.1 11-19c0-2.8-1-5.4-3.1-7.4Z" fill="#4285F4" />
            <circle cx="20" cy="16" r="4.6" fill="#FFFFFF" />
          </svg>
        </div>
      );

    case 'playstore':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-white shadow-md ring-1 ring-black/10`}>
          <svg viewBox="0 0 40 40" className="h-8 w-8">
            <path d="M8 6.5c-.6.4-1 1.2-1 2.2v22.6c0 1 .4 1.8 1 2.2l14.2-13.5L8 6.5Z" fill="#06B6D4" />
            <path d="M22.2 20 27.6 14.9 10.8 6c-.9-.5-2-.3-2.8.5L22.2 20Z" fill="#22C55E" />
            <path d="M22.2 20 8 33.5c.8.8 1.9 1 2.8.5l16.8-8.9L22.2 20Z" fill="#EF4444" />
            <path d="M27.6 14.9 22.2 20l5.4 5.1 4.9-2.7c1.4-.8 1.4-4 0-4.8l-4.9-2.7Z" fill="#FACC15" />
          </svg>
        </div>
      );

    case 'camera':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-gradient-to-br from-slate-700 via-slate-800 to-black shadow-md ring-1 ring-white/20`}>
          <svg viewBox="0 0 40 40" className="h-8 w-8">
            <rect x="5" y="11" width="30" height="21" rx="5" fill="#E2E8F0" />
            <path d="M14 7.5h12l2.5 3.5h-17L14 7.5Z" fill="#CBD5E1" />
            <circle cx="20" cy="21.5" r="7" fill="#0F172A" />
            <circle cx="20" cy="21.5" r="4.5" fill="#0284C7" />
            <circle cx="18.2" cy="19.8" r="1.5" fill="#BAE6FD" />
            <circle cx="30" cy="15.5" r="1.6" fill="#EF4444" />
          </svg>
        </div>
      );

    case 'gallery':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-white shadow-md ring-1 ring-black/10`}>
          <svg viewBox="0 0 40 40" className="h-8 w-8">
            <circle cx="20" cy="13" r="5" fill="#EA4335" opacity="0.9" />
            <circle cx="27" cy="20" r="5" fill="#FBBC04" opacity="0.9" />
            <circle cx="20" cy="27" r="5" fill="#34A853" opacity="0.9" />
            <circle cx="13" cy="20" r="5" fill="#4285F4" opacity="0.9" />
            <circle cx="20" cy="20" r="2.6" fill="#FFFFFF" />
          </svg>
        </div>
      );

    case 'calculator':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-gradient-to-br from-sky-500 to-blue-800 shadow-md ring-1 ring-white/20`}>
          <svg viewBox="0 0 40 40" className="h-8 w-8">
            <rect x="8" y="6" width="24" height="28" rx="4.5" fill="#0F172A" />
            <rect x="11" y="9" width="18" height="6" rx="2" fill="#38BDF8" />
            <rect x="11" y="18" width="4.5" height="4.5" rx="1" fill="#E2E8F0" />
            <rect x="17.8" y="18" width="4.5" height="4.5" rx="1" fill="#E2E8F0" />
            <rect x="24.5" y="18" width="4.5" height="4.5" rx="1" fill="#F59E0B" />
            <rect x="11" y="25" width="4.5" height="4.5" rx="1" fill="#E2E8F0" />
            <rect x="17.8" y="25" width="4.5" height="4.5" rx="1" fill="#E2E8F0" />
            <rect x="24.5" y="25" width="4.5" height="4.5" rx="1" fill="#10B981" />
          </svg>
        </div>
      );

    case 'calendar':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-white shadow-md ring-1 ring-black/10`}>
          <svg viewBox="0 0 40 40" className="h-8 w-8">
            <rect x="5" y="6" width="30" height="28" rx="5" fill="#EFF6FF" stroke="#2563EB" strokeWidth="1.5" />
            <path d="M5 11a5 5 0 0 1 5-5h20a5 5 0 0 1 5 5v4H5v-4Z" fill="#1D4ED8" />
            <text x="20" y="28" textAnchor="middle" fontSize="13" fontWeight="800" fill="#1E3A8A" fontFamily="system-ui, sans-serif">
              {new Date().getDate()}
            </text>
          </svg>
        </div>
      );

    case 'clock':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-gradient-to-br from-blue-600 to-indigo-800 shadow-md ring-1 ring-white/20`}>
          <svg viewBox="0 0 40 40" className="h-8 w-8">
            <circle cx="20" cy="20" r="13.5" fill="#FFFFFF" />
            <circle cx="20" cy="20" r="11" fill="none" stroke="#DBEAFE" strokeWidth="1.5" />
            <line x1="20" y1="20" x2="20" y2="12" stroke="#0F172A" strokeWidth="2.6" strokeLinecap="round" />
            <line x1="20" y1="20" x2="27" y2="20" stroke="#2563EB" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="20" cy="20" r="2" fill="#EF4444" />
          </svg>
        </div>
      );

    case 'settings':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-gradient-to-br from-slate-600 to-slate-900 shadow-md ring-1 ring-white/20`}>
          <svg viewBox="0 0 40 40" className="h-8 w-8">
            <path
              d="M17.2 6h5.6l.9 3.6c.9.3 1.8.8 2.6 1.4l3.4-1.4 2.8 4.8-2.6 2.3c.2.9.2 1.8.2 2.8s0 1.9-.2 2.8l2.6 2.3-2.8 4.8-3.4-1.4c-.8.6-1.7 1.1-2.6 1.4L22.8 34h-5.6l-.9-3.6c-.9-.3-1.8-.8-2.6-1.4l-3.4 1.4-2.8-4.8 2.6-2.3c-.2-.9-.2-1.8-.2-2.8s0-1.9.2-2.8L7.5 15.4l2.8-4.8 3.4 1.4c.8-.6 1.7-1.1 2.6-1.4L17.2 6Z"
              fill="#CBD5E1"
            />
            <circle cx="20" cy="20" r="5.5" fill="#0F172A" />
            <circle cx="20" cy="20" r="3" fill="#38BDF8" />
          </svg>
        </div>
      );

    case 'files':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-white shadow-md ring-1 ring-black/10`}>
          <svg viewBox="0 0 40 40" className="h-8 w-8">
            <path d="M5 11a3 3 0 0 1 3-3h7.5l3 3H32a3 3 0 0 1 3 3v15a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V11Z" fill="#2563EB" />
            <path d="M5 15h30v14a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V15Z" fill="#FACC15" />
            <rect x="11" y="19" width="18" height="2.4" rx="1.2" fill="#CA8A04" opacity="0.5" />
          </svg>
        </div>
      );

    case 'phone':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-gradient-to-br from-emerald-500 to-green-700 shadow-md ring-1 ring-white/20`}>
          <svg viewBox="0 0 40 40" className="h-7 w-7" fill="#FFFFFF">
            <path d="M12.6 8.3c.7-.6 1.7-.5 2.3.2l2.8 3.5c.5.7.4 1.5-.2 2.1l-1.7 1.8c1.4 2.7 3.6 4.9 6.3 6.3l1.8-1.7c.6-.6 1.4-.7 2.1-.2l3.5 2.8c.7.6.8 1.6.2 2.3l-2 2.4c-.9 1-2.4 1.4-3.7 1.1C16.7 27 10.7 21 8.9 13.7c-.3-1.3.1-2.8 1.1-3.7l2.6-1.7Z" />
          </svg>
        </div>
      );

    case 'messages':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-gradient-to-br from-blue-500 to-blue-700 shadow-md ring-1 ring-white/20`}>
          <svg viewBox="0 0 40 40" className="h-7 w-7" fill="#FFFFFF">
            <path d="M7.5 10A3.5 3.5 0 0 1 11 6.5h18A3.5 3.5 0 0 1 32.5 10v14.5A3.5 3.5 0 0 1 29 28H15.5l-6.2 5A1.1 1.1 0 0 1 7.5 32V10Z" />
            <rect x="12" y="13.5" width="16" height="2.4" rx="1.2" fill="#2563EB" />
            <rect x="12" y="18.5" width="10.5" height="2.4" rx="1.2" fill="#2563EB" />
          </svg>
        </div>
      );

    case 'contacts':
      return (
        <div className={`flex ${sizeClass} items-center justify-center bg-gradient-to-br from-orange-500 to-amber-600 shadow-md ring-1 ring-white/20`}>
          <svg viewBox="0 0 40 40" className="h-7 w-7" fill="#FFFFFF">
            <circle cx="20" cy="14.5" r="5.3" />
            <path d="M10.5 30c0-4.6 4.2-8.2 9.5-8.2s9.5 3.6 9.5 8.2v1.2h-19V30Z" />
          </svg>
        </div>
      );
  }
};

export const GeneratedAppBadge: React.FC<{
  name: string;
  iconColor: string;
  iconSymbol: string;
  iconSvgDataUrl?: string | null;
  sizeClass?: string;
}> = ({ name, iconColor, iconSymbol, iconSvgDataUrl, sizeClass = 'h-12 w-12 rounded-[16px]' }) => {
  if (iconSvgDataUrl) {
    return (
      <img
        src={iconSvgDataUrl}
        alt={name}
        className={`${sizeClass} object-cover shadow-md ring-1 ring-white/20`}
      />
    );
  }
  return (
    <div
      className={`flex ${sizeClass} items-center justify-center font-display text-base font-extrabold text-white shadow-md ring-1 ring-white/20`}
      style={{ background: `linear-gradient(135deg, ${iconColor || '#10A37F'}, #0F172A)` }}
    >
      {(iconSymbol || name.slice(0, 2) || 'MA').toUpperCase()}
    </div>
  );
};
