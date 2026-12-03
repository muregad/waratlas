import React from 'react';
import { Link2, RefreshCw, Search, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { Button, IconButton, Kbd } from '../components/ui';
import { useWB, wb } from '../store/useWorkbenchStore';
import { formatYearRange } from '../utils/format';
import { BrandMark } from './BrandMark';

interface TopBarProps {
  totalMatched: number;
  isFetching: boolean;
  apiOffline: boolean;
  onRetry: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  totalMatched,
  isFetching,
  apiOffline,
  onRetry,
}) => {
  const { q, scopedConflict, startYear, endYear } = useWB((s) => ({
    q: s.q,
    scopedConflict: s.scopedConflict,
    startYear: s.startYear,
    endYear: s.endYear,
  }));

  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success('Research view URL copied to clipboard');
    } catch {
      toast.error('Could not copy URL');
    }
  };

  return (
    <header className="h-12 shrink-0 px-3.5 bg-surface paper border-b border-line flex items-center justify-between gap-3 z-30">
      {/* Left: Atlas Brand & Temporal Span */}
      <div className="flex items-center gap-2.5 min-w-0">
        <BrandMark className="w-7 h-7 shrink-0" />
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <h1 className="font-display text-[17px] font-semibold tracking-tight text-ink leading-none">
              WarAtlas
            </h1>
            <span className="hidden lg:inline text-[10px] smallcaps font-semibold text-brass">
              Historical Conflict Archive
            </span>
          </div>
          <p className="text-[10px] text-ink-faint font-num hidden sm:block leading-tight mt-0.5">
            {formatYearRange(startYear, endYear)}
          </p>
        </div>
      </div>

      {/* Center: Command Palette / Quick Search Trigger */}
      <div className="flex-1 max-w-md mx-2">
        <button
          type="button"
          onClick={() => wb().setPaletteOpen(true)}
          className="w-full h-8 px-3 rounded-lg bg-surface-2 hover:bg-surface-3/80 border border-line hover:border-line-strong transition-colors flex items-center justify-between gap-2 text-xs text-ink-muted shadow-card"
          aria-label="Open search and command palette"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Search className="w-3.5 h-3.5 text-ink-faint shrink-0" />
            {scopedConflict ? (
              <span className="truncate text-ink">
                <span className="text-accent font-medium">Scoped:</span> {scopedConflict.name}
              </span>
            ) : q ? (
              <span className="truncate text-ink">
                <span className="text-ink-faint">Query:</span> &ldquo;{q}&rdquo;
              </span>
            ) : (
              <span className="truncate text-ink-faint">
                Search wars, battles, empires, eras, or commands…
              </span>
            )}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 shrink-0">
            <Kbd>⌘K</Kbd>
          </span>
        </button>
      </div>

      {/* Right: Live Corpus Status & Share */}
      <div className="flex items-center gap-2 shrink-0">
        {apiOffline ? (
          <Button
            variant="danger"
            size="xs"
            icon={WifiOff}
            iconRight={RefreshCw}
            onClick={onRetry}
            title="API unreachable — click to retry"
          >
            API Offline · Retry
          </Button>
        ) : (
          <div
            className="hidden md:flex items-center gap-2 h-7 px-2.5 rounded-full bg-surface-2 border border-line text-[11px] shadow-card"
            aria-live="polite"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isFetching ? 'bg-brass animate-pulse' : 'bg-certainty'
              }`}
            />
            <span className="font-num font-semibold text-ink">
              {totalMatched.toLocaleString()}
            </span>
            <span className="text-ink-muted">conflicts</span>
          </div>
        )}

        <IconButton
          label="Copy shareable link to current view"
          variant="subtle"
          size="sm"
          onClick={copyShareLink}
        >
          <Link2 className="w-3.5 h-3.5" />
        </IconButton>
      </div>
    </header>
  );
};
