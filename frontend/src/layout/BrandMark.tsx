import React from 'react';

export const BrandMark: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg
    viewBox="0 0 36 36"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    {/* Outer engraved brass ring */}
    <circle
      cx="18"
      cy="18"
      r="16"
      stroke="var(--wa-brass)"
      strokeWidth="1.25"
      strokeOpacity="0.7"
    />
    <circle
      cx="18"
      cy="18"
      r="12.5"
      stroke="var(--wa-line-strong)"
      strokeWidth="0.8"
      strokeDasharray="2 2"
    />
    {/* Minor intercardinal points */}
    <path
      d="M18 18L26.5 9.5L20.5 18L26.5 26.5L18 20.5L9.5 26.5L15.5 18L9.5 9.5L18 15.5Z"
      fill="var(--wa-brass)"
      fillOpacity="0.45"
    />
    {/* Cardinal compass needle: North oxblood, South brass */}
    <path d="M18 3.5L21 18H15L18 3.5Z" fill="var(--wa-accent)" />
    <path d="M18 32.5L21 18H15L18 32.5Z" fill="var(--wa-brass)" />
    <path d="M3.5 18L18 15V21L3.5 18Z" fill="var(--wa-brass)" fillOpacity="0.8" />
    <path d="M32.5 18L18 15V21L32.5 18Z" fill="var(--wa-brass)" fillOpacity="0.8" />
    <circle cx="18" cy="18" r="2.3" fill="var(--wa-surface-2)" stroke="var(--wa-ink)" strokeWidth="1.1" />
  </svg>
);
