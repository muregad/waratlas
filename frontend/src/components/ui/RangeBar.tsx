import React from 'react';
import { formatNumber } from '../../utils/format';

interface RangeBarProps {
  low?: number | null;
  best?: number | null;
  high?: number | null;
  /** Shared log10 ceiling (default 8 = 100M) so bars compare fairly across conflicts. */
  domainMaxLog?: number;
  compact?: boolean;
  showLabels?: boolean;
}

function logPos(val: number | null | undefined, maxLog: number): number | null {
  if (val === null || val === undefined || val < 0) return null;
  if (val === 0) return 0;
  return Math.min(100, Math.max(0, (Math.log10(val + 1) / maxLog) * 100));
}

/**
 * Cartographic uncertainty bar: renders a low–high whisker span and a best-estimate
 * focal marker on a logarithmic scale (1 to 10^domainMaxLog).
 */
export const RangeBar: React.FC<RangeBarProps> = ({
  low,
  best,
  high,
  domainMaxLog = 8,
  compact = false,
  showLabels = false,
}) => {
  const pLow = logPos(low, domainMaxLog);
  const pBest = logPos(best, domainMaxLog);
  const pHigh = logPos(high, domainMaxLog);

  const spanStart = pLow ?? pBest ?? pHigh;
  const spanEnd = pHigh ?? pBest ?? pLow;

  if (spanStart === null || spanEnd === null) {
    return <span className="text-[11px] text-ink-faint italic">Unrecorded</span>;
  }

  const left = Math.min(spanStart, spanEnd);
  const right = Math.max(spanStart, spanEnd);
  const hasRange = right - left > 1.2;

  return (
    <div className="w-full">
      <div
        className={`relative w-full ${
          compact ? 'h-2' : 'h-2.5'
        } rounded-full bg-surface-3 border border-line/70 overflow-visible`}
        title={`Low: ${formatNumber(low)} · Best: ${formatNumber(best)} · High: ${formatNumber(high)}`}
      >
        {/* Subtle log decade ticks */}
        {!compact &&
          [3, 4, 5, 6, 7].map((dec) =>
            dec < domainMaxLog ? (
              <span
                key={dec}
                className="absolute inset-y-0 w-px bg-line/70"
                style={{ left: `${(dec / domainMaxLog) * 100}%` }}
              />
            ) : null
          )}

        {/* Uncertainty interval [low, high] */}
        {hasRange && (
          <div
            className="absolute top-1/2 -translate-y-1/2 h-1.5 rounded-full bg-casualty/35 border border-casualty/55"
            style={{ left: `${left}%`, width: `${Math.max(2, right - left)}%` }}
          />
        )}

        {/* Best estimate dot */}
        {pBest !== null && (
          <span
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 ${
              compact ? 'w-2 h-2' : 'w-2.5 h-2.5'
            } rounded-full bg-casualty ring-2 ring-surface-2 shadow-card`}
            style={{ left: `${pBest}%` }}
          />
        )}
      </div>

      {showLabels && (low != null || high != null) && (
        <div className="mt-1 flex items-center justify-between text-[10px] font-num text-ink-faint">
          <span>Low {formatNumber(low)}</span>
          <span>High {formatNumber(high)}</span>
        </div>
      )}
    </div>
  );
};
