import React, { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import { BarChart3, Globe2, X } from 'lucide-react';
import type { AnalyticsSummaryResponse } from '../types/conflict';
import { useWorkbenchStore } from '../store/useWorkbenchStore';
import { CONFLICT_TYPE_COLORS, formatNumber, formatYear, formatYearRange } from '../utils/format';

interface AnalyticsDrawerProps {
  analytics?: AnalyticsSummaryResponse;
  isLoading: boolean;
}

export const AnalyticsDrawer: React.FC<AnalyticsDrawerProps> = ({ analytics, isLoading }) => {
  const centuryRef = useRef<HTMLDivElement | null>(null);
  const typeRef = useRef<HTMLDivElement | null>(null);
  const {
    uiTheme,
    syncAnalyticsToViewport,
    setSyncAnalyticsToViewport,
    setAnalyticsOpen,
    selectConflict,
  } = useWorkbenchStore();

  useEffect(() => {
    if (!analytics || !centuryRef.current) return;
    const isLight = uiTheme === 'light';
    const chart = echarts.init(centuryRef.current);
    chart.setOption({
      grid: { left: 44, right: 16, top: 20, bottom: 28 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: isLight ? 'rgba(255,255,255,0.98)' : 'rgba(9,13,22,0.95)',
        borderColor: isLight ? '#cbd5e1' : '#334155',
        textStyle: { color: isLight ? '#0f172a' : '#e2e8f0', fontSize: 11 },
      },
      xAxis: {
        type: 'category',
        data: analytics.by_century.map((c) => formatYear(c.century_start)),
        axisLabel: { color: isLight ? '#475569' : '#94a3b8', fontSize: 10 },
        axisLine: { lineStyle: { color: isLight ? '#cbd5e1' : '#334155' } },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: isLight ? '#475569' : '#94a3b8', fontSize: 10 },
        splitLine: { lineStyle: { color: isLight ? '#e2e8f0' : '#1e293b' } },
      },
      series: [
        {
          name: 'Conflicts',
          type: 'bar',
          data: analytics.by_century.map((c) => c.count),
          itemStyle: { color: isLight ? '#d97706' : '#f59e0b', borderRadius: [3, 3, 0, 0] },
        },
      ],
    });
    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      chart.dispose();
    };
  }, [analytics, uiTheme]);

  useEffect(() => {
    if (!analytics || !typeRef.current) return;
    const isLight = uiTheme === 'light';
    const chart = echarts.init(typeRef.current);
    chart.setOption({
      tooltip: {
        trigger: 'item',
        backgroundColor: isLight ? 'rgba(255,255,255,0.98)' : 'rgba(9,13,22,0.95)',
        borderColor: isLight ? '#cbd5e1' : '#334155',
        textStyle: { color: isLight ? '#0f172a' : '#e2e8f0', fontSize: 11 },
      },
      series: [
        {
          type: 'pie',
          radius: ['46%', '76%'],
          label: { color: isLight ? '#334155' : '#cbd5e1', fontSize: 10 },
          data: analytics.by_conflict_type.slice(0, 8).map((t) => ({
            name: t.conflict_type,
            value: t.count,
            itemStyle: { color: CONFLICT_TYPE_COLORS[t.conflict_type]?.hex || '#64748b' },
          })),
        },
      ],
    });
    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      chart.dispose();
    };
  }, [analytics, uiTheme]);

  return (
    <div className="fixed inset-x-0 top-12 bottom-[114px] z-30 bg-slate-950/96 backdrop-blur-xl overflow-y-auto px-6 py-5">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-serif-display text-lg font-semibold text-white">
                Synchronized Research Analytics
              </h2>
              <p className="text-xs text-slate-400">
                Computed live against your active temporal, faceted, and spatial filters (top-level wars used for fatality sums to prevent battle double-counting).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 cursor-pointer">
              <Globe2 className="w-3.5 h-3.5 text-sky-400" />
              <span>Sync to Current Map Viewport</span>
              <input
                type="checkbox"
                checked={syncAnalyticsToViewport}
                onChange={(e) => setSyncAnalyticsToViewport(e.target.checked)}
                className="accent-sky-500"
              />
            </label>
            <button
              onClick={() => setAnalyticsOpen(false)}
              className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isLoading || !analytics ? (
          <div className="py-20 text-center text-slate-400 text-sm">Computing spatial-temporal aggregations...</div>
        ) : (
          <>
            {/* KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800">
                <div className="text-[11px] uppercase text-slate-500">Matched Records</div>
                <div className="font-mono-num text-2xl font-bold text-white mt-1">
                  {analytics.total_conflicts.toLocaleString()}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {analytics.top_level_wars.toLocaleString()} top-level wars •{' '}
                  {analytics.battles_and_campaigns.toLocaleString()} battles/campaigns
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800">
                <div className="text-[11px] uppercase text-slate-500">Est. Fatalities (Best)</div>
                <div className="font-mono-num text-2xl font-bold text-rose-400 mt-1">
                  {formatNumber(analytics.total_casualties_best)}
                </div>
                <div className="font-mono-num text-[11px] text-slate-400 mt-0.5">
                  Range: {formatNumber(analytics.total_casualties_low)} – {formatNumber(analytics.total_casualties_high)}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800">
                <div className="text-[11px] uppercase text-slate-500">Avg Duration</div>
                <div className="font-mono-num text-2xl font-bold text-amber-300 mt-1">
                  {analytics.avg_duration_years} yrs
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">Across matched conflicts</div>
              </div>
              <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800">
                <div className="text-[11px] uppercase text-slate-500">Mean Certainty</div>
                <div className="font-mono-num text-2xl font-bold text-emerald-400 mt-1">
                  {Math.round(analytics.avg_certainty * 100)}%
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">Historiographical confidence</div>
              </div>
            </div>

            {/* Charts Row */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
                  Conflict Frequency by Century
                </h3>
                <div ref={centuryRef} className="w-full h-64" />
              </div>
              <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
                  Typology Breakdown
                </h3>
                <div ref={typeRef} className="w-full h-64" />
              </div>
            </div>

            {/* Bottom Tables Row */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-3">
                  Most Frequent Belligerent Polities
                </h3>
                <div className="space-y-1.5 text-xs">
                  {analytics.top_belligerents.map((b, i) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between py-1.5 px-2 rounded bg-slate-950/60"
                    >
                      <span className="text-slate-200 truncate">
                        <span className="text-slate-500 font-mono-num mr-2">{i + 1}.</span>
                        {b.name}
                      </span>
                      <span className="font-mono-num text-amber-300 shrink-0">
                        {b.count} conflicts
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-3">
                  Deadliest Top-Level Conflicts in Selection
                </h3>
                <div className="space-y-1.5 text-xs">
                  {analytics.deadliest_conflicts.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        setAnalyticsOpen(false);
                        selectConflict(c.id);
                      }}
                      className="w-full flex items-center justify-between py-1.5 px-2 rounded bg-slate-950/60 hover:bg-slate-800 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-slate-100 font-medium truncate">{c.name}</div>
                        <div className="text-[10px] font-mono-num text-slate-500">
                          {formatYearRange(c.start_year, c.end_year)} • {c.region}
                        </div>
                      </div>
                      <span className="font-mono-num text-rose-300 font-semibold shrink-0 ml-2">
                        {formatNumber(c.casualties_best)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
