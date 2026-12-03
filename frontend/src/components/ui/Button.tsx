import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Tip } from './Tooltip';

type Variant = 'primary' | 'subtle' | 'ghost' | 'brass' | 'spatial' | 'danger';
type Size = 'xs' | 'sm' | 'md';

const VARIANT_CLASSES: Record<Variant, { idle: string; active: string }> = {
  primary: {
    idle: 'bg-accent hover:bg-accent-strong text-on-accent border-transparent shadow-card',
    active: 'bg-accent-strong text-on-accent border-transparent shadow-card',
  },
  subtle: {
    idle: 'bg-surface-2 hover:bg-surface-3 text-ink border-line hover:border-line-strong',
    active: 'bg-accent-soft text-accent border-accent/45 font-semibold',
  },
  ghost: {
    idle: 'bg-transparent hover:bg-surface-3/80 text-ink-muted hover:text-ink border-transparent',
    active: 'bg-accent-soft text-accent border-accent/35 font-semibold',
  },
  brass: {
    idle: 'bg-brass-soft hover:bg-brass/20 text-brass border-brass/35',
    active: 'bg-brass/25 text-brass border-brass/60 font-semibold',
  },
  spatial: {
    idle: 'bg-spatial-soft hover:bg-spatial/20 text-spatial border-spatial/35',
    active: 'bg-spatial/25 text-spatial border-spatial/60 font-semibold',
  },
  danger: {
    idle: 'bg-surface-2 hover:bg-danger/12 text-danger border-line hover:border-danger/40',
    active: 'bg-danger/15 text-danger border-danger/50 font-semibold',
  },
};

const SIZE_CLASSES: Record<Size, string> = {
  xs: 'h-6 px-2 text-[11px] gap-1 rounded-md',
  sm: 'h-7.5 px-2.5 text-xs gap-1.5 rounded-lg',
  md: 'h-9 px-3.5 text-xs gap-2 rounded-lg',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  active?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'subtle',
      size = 'sm',
      icon: Icon,
      iconRight: IconRight,
      active = false,
      className = '',
      children,
      type = 'button',
      ...rest
    },
    ref
  ) => {
    const v = VARIANT_CLASSES[variant][active ? 'active' : 'idle'];
    return (
      <button
        ref={ref}
        type={type}
        aria-pressed={active || undefined}
        className={`inline-flex items-center justify-center font-medium border transition-colors duration-150 disabled:opacity-45 disabled:pointer-events-none shrink-0 ${SIZE_CLASSES[size]} ${v} ${className}`}
        {...rest}
      >
        {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
        {children}
        {IconRight && <IconRight className="w-3.5 h-3.5 shrink-0" />}
      </button>
    );
  }
);
Button.displayName = 'Button';

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  kbd?: string;
  tipSide?: 'top' | 'right' | 'bottom' | 'left';
  variant?: Variant;
  size?: 'xs' | 'sm' | 'md';
  active?: boolean;
  badge?: number | string | null;
}

const ICON_SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'w-6 h-6 rounded-md',
  sm: 'w-7.5 h-7.5 rounded-lg',
  md: 'w-9 h-9 rounded-xl',
};

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    {
      label,
      kbd,
      tipSide = 'top',
      variant = 'ghost',
      size = 'sm',
      active = false,
      badge,
      className = '',
      children,
      type = 'button',
      ...rest
    },
    ref
  ) => {
    const v = VARIANT_CLASSES[variant][active ? 'active' : 'idle'];
    const btn = (
      <button
        ref={ref}
        type={type}
        aria-label={label}
        aria-pressed={active || undefined}
        className={`relative inline-flex items-center justify-center border transition-colors duration-150 disabled:opacity-45 disabled:pointer-events-none shrink-0 ${ICON_SIZE_CLASSES[size]} ${v} ${className}`}
        {...rest}
      >
        {children}
        {badge !== undefined && badge !== null && badge !== 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-accent text-on-accent font-num text-[10px] font-bold flex items-center justify-center shadow-card">
            {badge}
          </span>
        )}
      </button>
    );
    return (
      <Tip content={label} kbd={kbd} side={tipSide}>
        {btn}
      </Tip>
    );
  }
);
IconButton.displayName = 'IconButton';
