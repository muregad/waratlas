import React, { useState } from 'react';
import {
  Check,
  Compass,
  Pentagon,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Undo2,
  WifiOff,
  X,
} from 'lucide-react';
import { Button, IconButton, Kbd } from '../../components/ui';
import { DOMAIN_END, DOMAIN_START, useWB, wb } from '../../store/useWorkbenchStore';
import { formatYearRange } from '../../utils/format';

export const FEATURED_DOSSIERS = [
  { slug: 'greco-persian-wars', label: 'Greco-Persian Wars', years: '499–449 BCE' },
  { slug: 'second-punic-war', label: 'Second Punic War', years: '218–201 BCE' },
  { slug: 'mongol-conquests', label: 'Mongol Conquests', years: '1206–1368 CE' },
  { slug: 'thirty-years-war', label: "Thirty Years' War", years: '1618–1648 CE' },
  { slug: 'napoleonic-wars', label: 'Napoleonic Wars', years: '1803–1815 CE' },
  { slug: 'second-world-war', label: 'World War II', years: '1939–1945 CE' },
];

export const DrawPolygonBanner: React.FC = () => {
  const { isDrawingPolygon, vertexCount } = useWB((s) => ({
    isDrawingPolygon: s.isDrawingPolygon,
    vertexCount: s.draftPolygonPoints.length,
  }));

  if (!isDrawingPolygon) return null;

  return (
    <div className="absolute top-14 left-1/2 -translate-x-1/2 z-25 flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-surface-2/96 paper backdrop-blur-md border border-spatial/60 shadow-float text-xs animate-fade-in">
      <Pentagon className="w-4 h-4 text-spatial shrink-0" />
      <span className="text-ink">
        Click map to place vertices{' '}
        <span className="font-num text-spatial font-semibold">({vertexCount} placed, min 3)</span>
      </span>
      {vertexCount > 0 && (
        <Button
          variant="ghost"
          size="xs"
          icon={Undo2}
          onClick={() => wb().undoDraftPoint()}
          title="Undo last vertex (Backspace)"
        >
          Undo
        </Button>
      )}
      <Button
        variant="primary"
        size="xs"
        icon={Check}
        disabled={vertexCount < 3}
        onClick={() => wb().finishDraftPolygon()}
      >
        Apply <Kbd className="ml-0.5 bg-on-accent/15 text-on-accent border-on-accent/25">↵</Kbd>
      </Button>
      <IconButton
        label="Cancel polygon drawing"
        kbd="Esc"
        size="xs"
        onClick={() => wb().setDrawingPolygon(false)}
      >
        <X className="w-3.5 h-3.5" />
      </IconButton>
    </div>
  );
};

export const PlaybackYearOverlay: React.FC = () => {
  const { isPlaying, startYear, endYear } = useWB((s) => ({
    isPlaying: s.isPlaying,
    startYear: s.startYear,
    endYear: s.endYear,
  }));

  if (!isPlaying) return null;

  return (
    <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-15 px-5 py-2 rounded-2xl bg-surface/85 paper backdrop-blur-md border border-brass/40 shadow-float text-center animate-fade-in">
      <div className="text-[9.5px] smallcaps font-semibold text-brass">Historical Chronicle</div>
      <div className="font-display text-xl font-semibold text-ink font-num tracking-tight">
        {formatYearRange(startYear, endYear)}
      </div>
    </div>
  );
};

const WELCOME_DISMISSED_KEY = 'waratlas_welcome_dismissed_v2';

export const WelcomeCard: React.FC = () => {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return window.localStorage.getItem(WELCOME_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });

  const { hasRightPanel, isPlaying, isDrawing, hasCompare } = useWB((s) => ({
    hasRightPanel: s.rightStack.length > 0,
    isPlaying: s.isPlaying,
    isDrawing: s.isDrawingPolygon,
    hasCompare: s.compareIds.length > 0,
  }));

  if (dismissed || hasRightPanel || isPlaying || isDrawing || hasCompare) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(WELCOME_DISMISSED_KEY, '1');
    } catch {
      // ignore
    }
  };

  return (
    <div className="absolute bottom-3 left-3 z-20 max-w-md rounded-xl bg-surface/94 paper backdrop-blur-md border border-line shadow-float p-3 text-xs animate-fade-in">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-brass shrink-0" />
          <span className="font-display font-semibold text-ink">
            Featured Landmark Dossiers
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="hidden sm:inline-flex items-center gap-1 text-[10px] text-ink-faint">
            Search <Kbd>⌘K</Kbd>
          </span>
          <IconButton label="Dismiss card" size="xs" onClick={dismiss}>
            <X className="w-3 h-3" />
          </IconButton>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {FEATURED_DOSSIERS.map((d) => (
          <button
            key={d.slug}
            type="button"
            onClick={() => wb().selectConflict(d.slug)}
            className="px-2 py-1 rounded-lg bg-surface-2 hover:bg-accent-soft border border-line hover:border-accent/45 text-[11px] text-ink transition-colors flex items-center gap-1.5 shadow-card"
          >
            <span className="font-medium">{d.label}</span>
            <span className="font-num text-[9.5px] text-ink-faint">{d.years}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

interface MapEmptyStateProps {
  isEmpty: boolean;
  isFetching: boolean;
  apiOffline: boolean;
  onRetry: () => void;
}

export const MapEmptyState: React.FC<MapEmptyStateProps> = ({
  isEmpty,
  isFetching,
  apiOffline,
  onRetry,
}) => {
  if (apiOffline) {
    return (
      <div className="absolute inset-0 z-15 pointer-events-none flex items-center justify-center p-6">
        <div className="pointer-events-auto max-w-sm rounded-2xl bg-surface/96 paper backdrop-blur-md border border-line shadow-float p-5 text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-full bg-danger/12 border border-danger/35 flex items-center justify-center text-danger">
            <WifiOff className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-semibold text-ink">
              Cannot Reach the Archive Server
            </h3>
            <p className="mt-1 text-xs text-ink-muted leading-relaxed">
              The FastAPI PostGIS service is not responding. Start the stack with{' '}
              <code className="font-num px-1 py-0.5 rounded bg-surface-3 text-ink">./run.sh</code>{' '}
              and retry.
            </p>
          </div>
          <Button variant="primary" size="sm" icon={RefreshCw} onClick={onRetry}>
            Retry Connection
          </Button>
        </div>
      </div>
    );
  }

  if (!isEmpty || isFetching) return null;

  return (
    <div className="absolute inset-0 z-15 pointer-events-none flex items-center justify-center p-6">
      <div className="pointer-events-auto max-w-sm rounded-2xl bg-surface/96 paper backdrop-blur-md border border-line shadow-float p-5 text-center space-y-3">
        <div className="w-10 h-10 mx-auto rounded-full bg-brass-soft border border-brass/35 flex items-center justify-center text-brass">
          <Compass className="w-5 h-5" />
        </div>
        <div>
          <h3 className="font-display text-base font-semibold text-ink">
            No Conflicts Match Current Criteria
          </h3>
          <p className="mt-1 text-xs text-ink-muted leading-relaxed">
            Try widening the historical time window or clearing active typology, polity, or spatial
            polygon filters.
          </p>
        </div>
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="subtle"
            size="sm"
            onClick={() => wb().setTimeRange(DOMAIN_START, DOMAIN_END)}
          >
            Full Time Span
          </Button>
          <Button variant="primary" size="sm" icon={RotateCcw} onClick={() => wb().resetFilters()}>
            Reset All Filters
          </Button>
        </div>
      </div>
    </div>
  );
};
