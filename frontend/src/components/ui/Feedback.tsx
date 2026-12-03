import React from 'react';
import type { LucideIcon } from 'lucide-react';

export const Skeleton: React.FC<{ className?: string }> = ({ className = 'h-4 w-full' }) => (
  <div
    className={`relative overflow-hidden rounded-md bg-surface-3/90 ${className}`}
    aria-hidden="true"
  >
    <div
      className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-surface-2/60 to-transparent"
      style={{ animation: 'wa-shimmer 1.5s infinite' }}
    />
  </div>
);

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  compact?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  actions,
  compact = false,
}) => (
  <div
    className={`flex flex-col items-center justify-center text-center ${
      compact ? 'py-6 px-4' : 'py-10 px-6'
    } rounded-xl border border-dashed border-line bg-surface-2/60`}
  >
    {Icon && (
      <div className="w-9 h-9 rounded-full bg-surface-3 border border-line flex items-center justify-center text-brass mb-2.5">
        <Icon className="w-4 h-4" />
      </div>
    )}
    <div className="font-display text-sm font-semibold text-ink">{title}</div>
    {description && (
      <p className="mt-1 text-xs text-ink-muted max-w-xs leading-relaxed">{description}</p>
    )}
    {actions && <div className="mt-3 flex flex-wrap items-center justify-center gap-2">{actions}</div>}
  </div>
);

interface StatCardProps {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: 'default' | 'casualty' | 'certainty' | 'brass';
  children?: React.ReactNode;
}

const VALUE_TONE = {
  default: 'text-ink',
  casualty: 'text-casualty',
  certainty: 'text-certainty',
  brass: 'text-brass',
};

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  sub,
  tone = 'default',
  children,
}) => (
  <div className="rounded-xl bg-surface-2 border border-line px-3 py-2.5 shadow-card flex flex-col justify-between gap-1">
    <div>
      <div className="text-[10px] smallcaps font-semibold text-ink-faint">{label}</div>
      <div className={`font-num text-sm font-semibold leading-snug mt-0.5 ${VALUE_TONE[tone]}`}>
        {value}
      </div>
      {sub && <div className="text-[10px] text-ink-muted truncate mt-0.5">{sub}</div>}
    </div>
    {children}
  </div>
);
