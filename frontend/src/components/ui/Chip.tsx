import React from 'react';
import { X } from 'lucide-react';

type Tone = 'neutral' | 'accent' | 'brass' | 'certainty' | 'spatial' | 'casualty';

const TONE_CLASSES: Record<Tone, string> = {
  neutral: 'bg-surface-2 border-line text-ink-muted',
  accent: 'bg-accent-soft border-accent/35 text-accent',
  brass: 'bg-brass-soft border-brass/35 text-brass',
  certainty: 'bg-certainty-soft border-certainty/35 text-certainty',
  spatial: 'bg-spatial-soft border-spatial/35 text-spatial',
  casualty: 'bg-casualty/12 border-casualty/35 text-casualty',
};

interface ChipProps {
  tone?: Tone;
  swatch?: string;
  onRemove?: () => void;
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
}

export const Chip: React.FC<ChipProps> = ({
  tone = 'neutral',
  swatch,
  onRemove,
  onClick,
  children,
  className = '',
}) => (
  <span
    onClick={onClick}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    className={`inline-flex items-center gap-1.5 h-6 pl-2 ${
      onRemove ? 'pr-1' : 'pr-2'
    } rounded-full border text-[11px] font-medium leading-none shadow-card max-w-[240px] ${TONE_CLASSES[tone]} ${
      onClick ? 'cursor-pointer hover:border-line-strong' : ''
    } ${className}`}
  >
    {swatch && (
      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: swatch }} />
    )}
    <span className="truncate">{children}</span>
    {onRemove && (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        aria-label="Remove filter"
        className="w-4 h-4 rounded-full inline-flex items-center justify-center hover:bg-ink/10 transition-colors shrink-0"
      >
        <X className="w-2.5 h-2.5" />
      </button>
    )}
  </span>
);

export const Badge: React.FC<{
  tone?: Tone;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = 'neutral', children, className = '' }) => (
  <span
    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium leading-tight ${TONE_CLASSES[tone]} ${className}`}
  >
    {children}
  </span>
);
