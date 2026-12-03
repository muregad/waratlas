import React from 'react';
import * as ToggleGroup from '@radix-ui/react-toggle-group';

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  title?: string;
}

interface SegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  ariaLabel: string;
  size?: 'xs' | 'sm';
  className?: string;
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  size = 'xs',
  className = '',
}: SegmentedProps<T>) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      aria-label={ariaLabel}
      onValueChange={(next) => {
        if (next) onChange(next as T);
      }}
      className={`inline-flex items-center p-0.5 rounded-lg bg-surface-3/80 border border-line ${className}`}
    >
      {options.map((opt) => (
        <ToggleGroup.Item
          key={opt.value}
          value={opt.value}
          title={opt.title}
          className={`${
            size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
          } rounded-md font-medium transition-colors text-ink-muted hover:text-ink data-[state=on]:bg-surface-2 data-[state=on]:text-ink data-[state=on]:shadow-card whitespace-nowrap`}
        >
          {opt.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
