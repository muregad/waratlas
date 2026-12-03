import React from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { IconButton } from './Button';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export const Dialog: React.FC<DialogProps> = ({
  open,
  onOpenChange,
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-2xl',
  children,
}) => (
  <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
    <RadixDialog.Portal>
      <RadixDialog.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[3px] animate-fade-in" />
      <RadixDialog.Content
        tabIndex={-1}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className={`fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[calc(100vw-2rem)] ${maxWidthClass} max-h-[88vh] rounded-2xl bg-surface paper border border-line shadow-float flex flex-col overflow-hidden focus:outline-none animate-fade-in`}
      >
        <div className="px-5 py-3.5 border-b border-line flex items-center justify-between gap-3 shrink-0 bg-surface-2/60">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && <span className="text-accent shrink-0">{icon}</span>}
            <div className="min-w-0">
              <RadixDialog.Title className="font-display text-base font-semibold text-ink leading-snug truncate">
                {title}
              </RadixDialog.Title>
              {subtitle ? (
                <RadixDialog.Description className="text-[11px] text-ink-muted mt-0.5 truncate">
                  {subtitle}
                </RadixDialog.Description>
              ) : (
                <RadixDialog.Description className="sr-only">
                  Dialog window
                </RadixDialog.Description>
              )}
            </div>
          </div>
          <RadixDialog.Close asChild>
            <IconButton label="Close dialog" kbd="Esc" size="sm">
              <X className="w-4 h-4" />
            </IconButton>
          </RadixDialog.Close>
        </div>
        <div className="flex-1 overflow-y-auto scroll-thin p-5">{children}</div>
      </RadixDialog.Content>
    </RadixDialog.Portal>
  </RadixDialog.Root>
);
