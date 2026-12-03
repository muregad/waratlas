import React from 'react';

export const Kbd: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <kbd
    className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded border border-line bg-surface-3 text-[10px] font-num font-medium text-ink-muted leading-none select-none ${className}`}
  >
    {children}
  </kbd>
);
