import React, { useId } from 'react';
import { BrandLogo } from './BrandLogo';

interface RealisticMicIconProps {
  size?: number;
  muted?: boolean;
  active?: boolean;
  className?: string;
}

export const RealisticMicIcon: React.FC<RealisticMicIconProps> = ({
  size = 22,
  muted = false,
  active = false,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const capsuleGrad = `micCap-${uid}`;
  const grilleGrad = `micGrille-${uid}`;
  const metalGrad = `micMetal-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={capsuleGrad} x1="9" y1="3" x2="23" y2="19" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={muted ? '#FCA5A5' : active ? '#A7F3D0' : '#E5E7EB'} />
          <stop offset="45%" stopColor={muted ? '#EF4444' : active ? '#10B981' : '#94A3B8'} />
          <stop offset="100%" stopColor={muted ? '#991B1B' : active ? '#047857' : '#475569'} />
        </linearGradient>
        <linearGradient id={grilleGrad} x1="11" y1="4" x2="21" y2="13" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#0F172A" stopOpacity="0.35" />
        </linearGradient>
        <linearGradient id={metalGrad} x1="7" y1="14" x2="25" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={muted ? '#F87171' : '#E2E8F0'} />
          <stop offset="55%" stopColor={muted ? '#DC2626' : '#94A3B8'} />
          <stop offset="100%" stopColor={muted ? '#7F1D1D' : '#475569'} />
        </linearGradient>
      </defs>

      {/* Condenser capsule body */}
      <rect
        x="11"
        y="3.2"
        width="10"
        height="15.2"
        rx="5"
        fill={`url(#${capsuleGrad})`}
        stroke={muted ? '#FECACA' : active ? '#6EE7B7' : '#CBD5E1'}
        strokeWidth="0.9"
      />
      {/* Specular highlight */}
      <rect x="12.6" y="4.8" width="2.1" height="10.2" rx="1.05" fill="#FFFFFF" fillOpacity="0.36" />

      {/* Realistic acoustic mesh capsule slots */}
      <line x1="13" y1="7" x2="19" y2="7" stroke={`url(#${grilleGrad})`} strokeWidth="1.05" strokeLinecap="round" />
      <line x1="12.5" y1="9.4" x2="19.5" y2="9.4" stroke={`url(#${grilleGrad})`} strokeWidth="1.05" strokeLinecap="round" />
      <line x1="12.8" y1="11.8" x2="19.2" y2="11.8" stroke={`url(#${grilleGrad})`} strokeWidth="1.05" strokeLinecap="round" />

      {/* Collar ring */}
      <rect x="11.2" y="13.8" width="9.6" height="1.15" rx="0.55" fill="#0F172A" fillOpacity="0.32" />

      {/* U-shaped shock-mount cradle */}
      <path
        d="M7.5 14.5V15.5C7.5 20.194 11.306 24 16 24C20.694 24 24.5 20.194 24.5 15.5V14.5"
        stroke={`url(#${metalGrad})`}
        strokeWidth="2.35"
        strokeLinecap="round"
      />
      {/* Side pivot knobs */}
      <circle cx="7.5" cy="14.6" r="1.25" fill={`url(#${metalGrad})`} />
      <circle cx="24.5" cy="14.6" r="1.25" fill={`url(#${metalGrad})`} />

      {/* Stem & sculpted base */}
      <path d="M16 24V28.2" stroke={`url(#${metalGrad})`} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M11 28.5H21" stroke={`url(#${metalGrad})`} strokeWidth="2.4" strokeLinecap="round" />

      {muted && (
        <path
          d="M5.5 26.5L26.5 5.5"
          stroke="#EF4444"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
};

interface RealisticCallBadgeIconProps {
  logoSize?: number;
  className?: string;
}

export const RealisticCallBadgeIcon: React.FC<RealisticCallBadgeIconProps> = ({
  logoSize = 22,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const phoneGrad = `callHandset-${uid}`;

  return (
    <span className={`relative inline-flex items-center gap-1.5 shrink-0 ${className}`}>
      <BrandLogo size={logoSize} className="ring-1.5 ring-[#10A37F]/70 shadow-xs" />
      <svg
        width={Math.round(logoSize * 0.86)}
        height={Math.round(logoSize * 0.86)}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-xs"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={phoneGrad} x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#34D399" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>
        </defs>
        <path
          d="M6.62 10.79C8.06 13.62 10.38 15.94 13.21 17.38L15.41 15.18C15.68 14.91 16.08 14.82 16.43 14.94C17.55 15.31 18.76 15.51 20 15.51C20.55 15.51 21 15.96 21 16.51V20C21 20.55 20.55 21 20 21C10.61 21 3 13.39 3 4C3 3.45 3.45 3 4 3H7.5C8.05 3 8.5 3.45 8.5 4C8.5 5.25 8.7 6.45 9.07 7.57C9.18 7.92 9.1 8.31 8.82 8.59L6.62 10.79Z"
          fill={`url(#${phoneGrad})`}
        />
        {/* Live call sound arc waves */}
        <path
          d="M15.2 4.6C17.5 5.3 19.2 7.1 19.8 9.4"
          stroke="#34D399"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <path
          d="M14.3 7.6C15.6 8.1 16.5 9 16.9 10.3"
          stroke="#6EE7B7"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
};
