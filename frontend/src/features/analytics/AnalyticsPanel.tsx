import React, { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, PieChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { BarChart3, Globe2, X } from 'lucide-react';

echarts.use([BarChart, PieChart, GridComponent, TooltipComponent, CanvasRenderer]);
import {
  Button,
  IconButton,
  RangeBar,
  Skeleton,
  StatCard,
} from '../../components/ui';
import { CONFLICT_TYPES, typeColor } from '../../theme/palette';
import { useThemeTokens } from '../../theme/useThemeTokens';
import type { AnalyticsSummaryResponse } from '../../types/conflict';
import { useWB, wb } from '../../store/useWorkbenchStore';
import { formatNumber, formatYear, formatYearRange } from '../../utils/format';

interface AnalyticsPanelProps {
  analytics?: AnalyticsSummaryResponse;
  isLoading: boolean;
}

export const AnalyticsPanel: React.FC<AnalyticsPanelProps> = ({ analytics, isLoading }) => {
  const centuryRef = useRef<HTMLDivElement | null>(null);
  const typeRef = useRef<HTMLDivElement | null>(null);
  const tokens = useThemeTokens();
  const syncAnalyticsToViewport = useWB((s) => s.syncAnalyticsToViewport);

  // Century frequency chart with ResizeObserver
  useEffect(() => {
    const el = centuryRef.current;
    if (!analytics || !el) return;
    const chart = echarts.init(el);
    chart.setOption({
      animation: false,
      grid: { left: 40, right: 12, top: 14, bottom: 26 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: tokens.surface2,
        borderColor: tokens.line,
        textStyle: { color: tokens.ink, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
      },
      xAxis: {
        type: 'category',
        data: analytics.by_century.map((c) => formatYear(c.century_start)),
        axisLabel: { color: tokens.inkMuted, fontSize: 9.5 },
        axisLine: { lineStyle: { color: tokens.line } },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: tokens.inkMuted, fontSize: 9.5 },
        splitLine: { lineStyle: { color: tokens.line, type: 'dashed' } },
      },
      series: [
        {
          name: 'Conflicts',
          type: 'bar',
          data: analytics.by_century.map((c) => c.count),
          itemStyle: { color: tokens.brass, borderRadius: [3, 3, 0, 0] },
        },
      ],
    });
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [analytics, tokens]);

  // Typology breakdown doughnut chart with ResizeObserver
  useEffect(() => {
    const el = typeRef.current;
    if (!analytics || !el) return;
    const chart = echarts.init(el);
    chart.setOption({
      animation: false,
      tooltip: {
        trigger: 'item',
        backgroundColor: tokens.surface2,
        borderColor: tokens.line,
        textStyle: { color: tokens.ink, fontSize: 11 },
      },
      series: [
        {
          type: 'pie',
          radius: ['44%', '74%'],
          avoidLabelOverlap: true,
          itemStyle: { borderColor: tokens.surface2, borderWidth: 2, borderRadius: 4 },
          label: { color: tokens.inkMuted, fontSize: 10 },
          data: analytics.by_conflict_type.map((t) => ({
            name: CONFLICT_TYPES[t.conflict_type]?.label || t.conflict_type,
            value: t.count,
            itemStyle: { color: typeColor(t.conflict_type, tokens.theme) },
          })),
        },
      ],
    });
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [analytics, tokens]);

  const maxBelligerentCount = Math.max(
    1,
    ...(analytics?.top_belligerents || []).map((b) => b.count)
  );

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-line bg-surface-2/45 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BarChart3 className="w-4 h-4 text-brass shrink-0" />
          <h2 className="font-display text-sm font-semibold text-ink truncate">
            Corpus & Spatial Analytics
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="subtle"
            size="xs"
            icon={Globe2}
            active={syncAnalyticsToViewport}
            onClick={() => wb().setSyncAnalyticsToViewport(!syncAnalyticsToViewport)}
            title="Restrict analytics to current map viewport bounds"
          >
            {syncAnalyticsToViewport ? 'Viewport' : 'Global'}
          </Button>
          <IconButton
            label="Close analytics"
            kbd="Esc"
            size="xs"
            onClick={() => wb().closeRight()}
          >
            <X className="w-3.5 h-3.5" />
          </IconButton>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto scroll-thin p-4 space-y-4">
        {isLoading || !analytics ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <Skeleton className="h-20 rounded-xl" />
              <Skeleton className="h-20 rounded-xl" />
              <Skeleton className="h-16 rounded-xl" />
              <Skeleton className="h-16 rounded-xl" />
            </div>
            <Skeleton className="h-52 rounded-xl" />
            <Skeleton className="h-48 rounded-xl" />
          </div>
        ) : (
          <>
            {/* KPI Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              <StatCard
                label="Matched Conflicts"
                value={analytics.total_conflicts.toLocaleString()}
                sub={`${analytics.top_level_wars.toLocaleString()} wars · ${analytics.battles_and_campaigns.toLocaleString()} battles`}
              />
              <StatCard
                label="Est. Fatalities (Non-Double-Counted)"
                tone="casualty"
                value={formatNumber(analytics.total_casualties_best)}
                sub={`${formatNumber(analytics.total_casualties_low)} – ${formatNumber(
                  analytics.total_casualties_high
                )}`}
              >
                <RangeBar
                  low={analytics.total_casualties_low}
                  best={analytics.total_casualties_best}
                  high={analytics.total_casualties_high}
                  domainMaxLog={9}
                  compact
                />
              </StatCard>
              <StatCard
                label="Mean Duration"
                tone="brass"
                value={`${analytics.avg_duration_years} yrs`}
                sub="Across matched records"
              />
              <StatCard
                label="Mean Certainty"
                tone="certainty"
                value={`${Math.round(analytics.avg_certainty * 100)}%`}
                sub="Historiographical score"
              />
            </div>

            {/* Century Histogram */}
            <div className="rounded-xl bg-surface-2 border border-line p-3.5 shadow-card">
              <h3 className="text-[10.5px] smallcaps font-semibold text-ink-faint mb-1.5">
                Conflict Frequency by Century
              </h3>
              <div ref={centuryRef} className="w-full h-48" />
            </div>

            {/* Typology Doughnut */}
            <div className="rounded-xl bg-surface-2 border border-line p-3.5 shadow-card">
              <h3 className="text-[10.5px] smallcaps font-semibold text-ink-faint mb-1">
                Typology Distribution
              </h3>
              <div ref={typeRef} className="w-full h-48" />
            </div>

            {/* Most Frequent Belligerent Polities */}
            <div className="rounded-xl bg-surface-2 border border-line p-3.5 shadow-card space-y-2">
              <h3 className="text-[10.5px] smallcaps font-semibold text-ink-faint">
                Most Frequent Belligerent Polities
              </h3>
              <div className="space-y-1">
                {analytics.top_belligerents.map((b, i) => {
                  const pct = Math.max(3, Math.round((b.count / maxBelligerentCount) * 100));
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => wb().toggleArrayFilter('polityIds', b.slug)}
                      className="relative w-full h-7 px-2.5 rounded-md overflow-hidden flex items-center justify-between text-xs hover:bg-surface-3/70 text-left"
                    >
                      <span
                        aria-hidden="true"
                        style={{ width: `${pct}%` }}
                        className="pointer-events-none absolute inset-y-0.5 left-0.5 rounded bg-brass/15"
                      />
                      <span className="relative truncate text-ink">
                        <span className="font-num text-ink-faint mr-1.5">{i + 1}.</span>
                        {b.name}
                      </span>
                      <span className="relative font-num text-[11px] text-brass font-medium shrink-0">
                        {b.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Deadliest Conflicts */}
            <div className="rounded-xl bg-surface-2 border border-line p-3.5 shadow-card space-y-2">
              <h3 className="text-[10.5px] smallcaps font-semibold text-ink-faint">
                Deadliest Top-Level Wars in Selection
              </h3>
              <div className="space-y-1">
                {analytics.deadliest_conflicts.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => wb().selectConflict(c.id)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-surface hover:bg-surface-3/70 border border-line/70 flex items-center justify-between gap-2 text-left transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ink truncate">{c.name}</div>
                      <div className="text-[10px] font-num text-ink-faint">
                        {formatYearRange(c.start_year, c.end_year)} · {c.region}
                      </div>
                    </div>
                    <span className="font-num text-xs font-semibold text-casualty shrink-0">
                      {formatNumber(c.casualties_best)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default AnalyticsPanel;
