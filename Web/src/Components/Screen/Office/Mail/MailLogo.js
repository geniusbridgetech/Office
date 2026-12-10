import React from 'react';

/** The GBT Mail mark: a white envelope on the brand purple tile, with an amber "new mail" dot. */
export default function MailLogo({ size = 36, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className={className} role="img" aria-label="GBT Mail">
      <defs>
        <linearGradient id="gbtMailTile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5a37b8" />
          <stop offset="0.55" stopColor="#3c267e" />
          <stop offset="1" stopColor="#5b1d5c" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#gbtMailTile)" />
      {/* envelope */}
      <rect x="7.5" y="11.5" width="25" height="18" rx="4" fill="#fff" />
      <path d="M9.5 14.5l8.6 6.9a3 3 0 0 0 3.8 0l8.6-6.9" fill="none" stroke="#3c267e" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      {/* new mail dot */}
      <circle cx="31.5" cy="10.5" r="5.2" fill="#f59e0b" stroke="#3c267e" strokeWidth="2" />
    </svg>
  );
}
