import React, { useMemo } from 'react';
import { Shield } from 'lucide-react';
import { EmptyState } from '../../components/ui';
import type { EstimateClaimInfo, SourceRecord } from '../../types/conflict';
import { formatMetricLabel, formatNumber } from '../../utils/format';

interface EstimatesViewProps {
  estimates: EstimateClaimInfo[];
  sources: SourceRecord[];
}

const pickLogAxisDecades = (maxLog: number): number[] => {
  if (maxLog <= 3) return [0, 1, 2, 3].filter((d) => d <= maxLog);
  if (maxLog === 4) return [0, 2, 3, 4];
  if (maxLog === 5) return [0, 2, 3, 5];
  if (maxLog === 6) return [0, 2, 4, 6];
  if (maxLog === 7) return [0, 2, 5, 7];
  if (maxLog === 8) return [0, 2, 4, 6, 8];
  return [0, 3, 6, maxLog];
};

const formatLogTick = (dec: number): string => {
  if (dec === 0) return '1';
  if (dec === 1) return '10';
  if (dec === 2) return '100';
  if (dec < 6) return `${Math.pow(10, dec - 3)}k`;
  if (dec < 9) return `${Math.pow(10, dec - 6)}M`;
  return `${Math.pow(10, dec - 9)}B`;
};

export const EstimatesView: React.FC<EstimatesViewProps> = ({ estimates, sources }) => {
  const chartDomainMaxLog = useMemo(() => {
    let maxVal = 1000;
    for (const e of estimates) {
      for (const v of [e.value_low, e.value_best, e.value_high]) {
        if (v != null && v > maxVal) maxVal = v;
      }
    }
    return Math.max(3, Math.ceil(Math.log10(maxVal + 1)));
  }, [estimates]);

  const toPct = (v?: number | null) => {
    if (v === null || v === undefined || v < 0) return null;
    if (v === 0) return 0;
    return Math.min(100, Math.max(0, (Math.log10(v + 1) / chartDomainMaxLog) * 100));
  };

  if (estimates.length === 0) {
    return (
      <div className="space-y-4">
        <EmptyState
          icon={Shield}
          title="No Quantitative Estimates Recorded"
          description="Ingested scholarly datasets do not record structured fatality figures for this conflict."
          compact
        />
        {sources.length > 0 && <DatasetCitations sources={sources} />}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-[11px] text-ink-muted leading-relaxed">
        WarAtlas preserves independent dataset claims side-by-side rather than collapsing disputed
        historiography into a single unattributed figure.
      </p>

      {/* Multi-Source Log Dumbbell Comparison Chart */}
      <div className="rounded-xl bg-surface-2 border border-line p-3.5 space-y-2.5 shadow-card">
        <div className="flex items-center justify-between text-[10px] smallcaps font-semibold text-ink-faint">
          <span>Source Disagreement (Log Scale)</span>
          <span>● Best · Whisker = Low–High</span>
        </div>

        <div className="space-y-2">
          {estimates.map((e, i) => {
            const pLow = toPct(e.value_low);
            const pBest = toPct(e.value_best);
            const pHigh = toPct(e.value_high);
            const start = pLow ?? pBest ?? pHigh ?? 0;
            const end = pHigh ?? pBest ?? pLow ?? 0;
            const left = Math.min(start, end);
            const right = Math.max(start, end);
            return (
              <div key={i} className="grid grid-cols-[112px_1fr_68px] items-center gap-2 text-[11px]">
                <div className="truncate">
                  <span className="font-num font-semibold uppercase text-ink">
                    {e.source_code}
                  </span>
                  <span className="text-[10px] text-ink-faint block truncate">
                    {formatMetricLabel(e.metric)}
                  </span>
                </div>

                <div className="relative h-4 flex items-center">
                  <div className="w-full h-1 rounded-full bg-surface-3 border border-line/70" />
                  {right - left > 1 && (
                    <div
                      className="absolute h-1.5 rounded-full bg-casualty/35 border border-casualty/60"
                      style={{ left: `${left}%`, width: `${right - left}%` }}
                    />
                  )}
                  {pLow !== null && (
                    <span
                      className="absolute w-1.5 h-2.5 rounded-sm bg-ink-faint -translate-x-1/2"
                      style={{ left: `${pLow}%` }}
                      title={`Low: ${formatNumber(e.value_low)}`}
                    />
                  )}
                  {pHigh !== null && (
                    <span
                      className="absolute w-1.5 h-2.5 rounded-sm bg-ink-faint -translate-x-1/2"
                      style={{ left: `${pHigh}%` }}
                      title={`High: ${formatNumber(e.value_high)}`}
                    />
                  )}
                  {pBest !== null && (
                    <span
                      className="absolute w-2.5 h-2.5 rounded-full bg-casualty ring-2 ring-surface-2 -translate-x-1/2"
                      style={{ left: `${pBest}%` }}
                      title={`Best: ${formatNumber(e.value_best)}`}
                    />
                  )}
                </div>

                <div className="text-right font-num font-semibold text-casualty text-[11px]">
                  {e.value_best != null ? formatNumber(e.value_best) : '—'}
                </div>
              </div>
            );
          })}
        </div>

        {/* Log axis labels */}
        <div className="grid grid-cols-[112px_1fr_68px] gap-2 pt-1.5 border-t border-line/70">
          <span />
          <div className="relative h-3.5 text-[9.5px] font-num text-ink-faint">
            {pickLogAxisDecades(chartDomainMaxLog).map((dec, idx, arr) => {
              const isFirst = idx === 0;
              const isLast = idx === arr.length - 1;
              return (
                <span
                  key={dec}
                  style={
                    isFirst
                      ? { left: 0 }
                      : isLast
                        ? { right: 0 }
                        : { left: `${(dec / chartDomainMaxLog) * 100}%` }
                  }
                  className={`absolute whitespace-nowrap ${
                    isFirst || isLast ? '' : '-translate-x-1/2'
                  }`}
                >
                  {formatLogTick(dec)}
                </span>
              );
            })}
          </div>
          <span />
        </div>
      </div>

      {/* Tabular Provenance Matrix */}
      <div className="overflow-x-auto rounded-xl border border-line bg-surface-2 shadow-card">
        <table className="w-full text-left text-[11px]">
          <thead className="bg-surface-3/80 text-ink-muted smallcaps text-[10px] border-b border-line sticky top-0">
            <tr>
              <th className="px-3 py-2">Dataset</th>
              <th className="px-3 py-2">Metric</th>
              <th className="px-3 py-2 text-right">Low</th>
              <th className="px-3 py-2 text-right">Best</th>
              <th className="px-3 py-2 text-right">High</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/80">
            {estimates.map((e, i) => (
              <tr key={i} className="hover:bg-surface-3/40">
                <td className="px-3 py-2">
                  <div className="font-semibold text-ink uppercase font-num">{e.source_code}</div>
                  {e.citation_note && (
                    <div className="text-[10px] text-ink-faint mt-0.5 max-w-[180px]">
                      {e.citation_note}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2 text-ink-muted">{formatMetricLabel(e.metric)}</td>
                <td className="px-3 py-2 text-right font-num text-ink-muted">
                  {e.value_low != null ? formatNumber(e.value_low) : '—'}
                </td>
                <td className="px-3 py-2 text-right font-num text-casualty font-semibold">
                  {e.value_best != null ? formatNumber(e.value_best) : '—'}
                </td>
                <td className="px-3 py-2 text-right font-num text-ink-muted">
                  {e.value_high != null ? formatNumber(e.value_high) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {sources.length > 0 && <DatasetCitations sources={sources} />}
    </div>
  );
};

const DatasetCitations: React.FC<{ sources: SourceRecord[] }> = ({ sources }) => (
  <div className="space-y-2">
    <h3 className="text-[10.5px] smallcaps font-semibold text-ink-faint">
      Contributing Dataset Citations
    </h3>
    {sources.map((s) => (
      <div key={s.code} className="p-3 rounded-xl bg-surface-2 border border-line shadow-card">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-ink">{s.name}</span>
          {s.license && <span className="text-[10px] font-num text-ink-faint">{s.license}</span>}
        </div>
        {s.description && <p className="text-[11px] text-ink-muted mt-1">{s.description}</p>}
      </div>
    ))}
  </div>
);
