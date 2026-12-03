import React from 'react';
import * as RadixTooltip from '@radix-ui/react-tooltip';
import { Kbd } from './Kbd';

export const TooltipProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <RadixTooltip.Provider delayDuration={280} skipDelayDuration={150}>
    {children}
  </RadixTooltip.Provider>
);

interface TipProps {
  content?: React.ReactNode;
  kbd?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  children: React.ReactElement;
}

export const Tip: React.FC<TipProps> = ({
  content,
  kbd,
  side = 'top',
  align = 'center',
  children,
}) => {
  if (!content && !kbd) return children;
  return (
    <RadixTooltip.Root>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          side={side}
          align={align}
          sideOffset={6}
          className="z-[90] max-w-xs px-2.5 py-1.5 rounded-lg bg-surface-2 border border-line shadow-float text-[11px] text-ink flex items-center gap-2 select-none animate-fade-in"
        >
          {content && <span>{content}</span>}
          {kbd && <Kbd>{kbd}</Kbd>}
          <RadixTooltip.Arrow className="fill-line" width={8} height={4} />
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
};
