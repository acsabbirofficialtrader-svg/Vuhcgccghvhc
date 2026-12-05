import React, { useState } from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 28, className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[#090B0E] ring-1 ring-[#10A37F]/60 select-none ${className}`}
        style={{ width: size, height: size }}
        aria-label="Mafia AI"
      >
        <svg viewBox="0 0 64 64" width={size} height={size} fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="mafiaRing" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#10A37F" />
              <stop offset="100%" stopColor="#34D399" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="30" fill="#0B0E14" stroke="url(#mafiaRing)" strokeWidth="2.5" />
          <path
            d="M32 13L48 20V33C48 43 41 49.5 32 52C23 49.5 16 43 16 33V20L32 13Z"
            fill="#10A37F"
            fillOpacity="0.16"
            stroke="#34D399"
            strokeWidth="2"
          />
          <path
            d="M22.5 40V24.5L32 33.5L41.5 24.5V40"
            stroke="#FFFFFF"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full bg-[#090B0E] ring-1 ring-[#10A37F]/50 select-none overflow-hidden ${className}`}
      style={{ width: size, height: size }}
    >
      <img
        src="/mafia-logo.png"
        alt="Mafia AI"
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="h-full w-full object-cover select-none"
        draggable={false}
      />
    </span>
  );
};
