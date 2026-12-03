import React from 'react';
import { MapPin } from 'lucide-react';
import { RangeBar } from '../../components/ui';
import { primaryTypeColor } from '../../theme/palette';
import { useWB } from '../../store/useWorkbenchStore';
import { formatNumber, formatYearRange, humanize } from '../../utils/format';
import type { HoverState } from './useDeckLayers';

export const HoverCard: React.FC<{ hovered: HoverState | null }> = ({ hovered }) => {
  const uiTheme = useWB((s) => s.uiTheme);
  if (!hovered) return null;

  const { item, x, y } = hovered;
  const cardWidth = 288;
  const left =
    x + 18 + cardWidth > window.innerWidth
      ? Math.max(12, x - cardWidth - 14)
      : x + 16;
  const top = Math.min(Math.max(56, y - 16), window.innerHeight - 220);
  const swatch = primaryTypeColor(item.conflict_types, uiTheme);

  return (
    <div
      className="pointer-events-none fixed z-50 w-72 rounded-xl bg-surface-2/96 paper border border-line shadow-float px-3.5 py-2.5 text-xs backdrop-blur-md animate-fade-in"
      style={{ left, top }}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="inline-flex items-center gap-1.5 text-[10px] smallcaps font-semibold text-brass">
          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: swatch }} />
          {humanize(item.granularity)}
          {item.conflict_types[0] ? ` · ${humanize(item.conflict_types[0])}` : ''}
        </span>
        <span className="font-num text-[10px] text-certainty">
          {Math.round(item.certainty_score * 100)}% cert.
        </span>
      </div>

      <div className="font-display text-sm font-semibold text-ink leading-snug">
        {item.name}
      </div>

      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
        <span className="font-num font-medium text-brass">
          {formatYearRange(item.start_year, item.end_year, item.start_precision, item.end_precision)}
        </span>
        {item.region && (
          <>
            <span>·</span>
            <span>{item.region}</span>
          </>
        )}
      </div>

      {item.location_name && (
        <div className="mt-1 flex items-center gap-1 text-[10.5px] text-ink-faint truncate">
          <MapPin className="w-3 h-3 shrink-0" />
          <span className="truncate">{item.location_name}</span>
        </div>
      )}

      {item.belligerents_preview?.length > 0 && (
        <div className="mt-1 text-[10.5px] text-ink-muted truncate">
          {item.belligerents_preview.slice(0, 3).join(' · ')}
        </div>
      )}

      {(item.casualties_best != null || item.casualties_low != null || item.casualties_high != null) && (
        <div className="mt-2 pt-2 border-t border-line/80 space-y-1">
          <div className="flex items-center justify-between text-[10.5px]">
            <span className="text-ink-faint">Est. Fatalities</span>
            <span className="font-num font-semibold text-casualty">
              {formatNumber(item.casualties_best)}
            </span>
          </div>
          <RangeBar
            low={item.casualties_low}
            best={item.casualties_best}
            high={item.casualties_high}
            compact
          />
        </div>
      )}

      <div className="mt-2 text-[10px] text-ink-faint">Click marker to inspect dossier</div>
    </div>
  );
};
