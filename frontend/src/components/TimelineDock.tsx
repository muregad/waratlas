import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { FastForward, Pause, Play, RotateCcw, ZoomIn } from 'lucide-react';
import type { HistogramBin } from '../types/conflict';
import { useWorkbenchStore } from '../store/useWorkbenchStore';
import { ERA_PRESETS, formatNumber, formatYear } from '../utils/format';

interface TimelineDockProps {
  bins: HistogramBin[];
  totalMatched: number;
}

const SPEEDS = [5, 15, 50, 150];

// Piecewise era-weighted mapping so ancient & modern history both get comfortable visual space
const ANCHORS: [number, number][] = [
  [-3000, 0.0],
  [-1200, 0.12],
  [500, 0.28],
  [1500, 0.48],
  [1789, 0.65],
  [1914, 0.82],
  [2026, 1.0],
];

function yearToFrac(year: number, domStart: number, domEnd: number, weighted: boolean): number {
  if (!weighted || domStart !== -3000 || domEnd !== 2026) {
    return Math.max(0, Math.min(1, (year - domStart) / Math.max(1, domEnd - domStart)));
  }
  if (year <= ANCHORS[0][0]) return 0;
  if (year >= ANCHORS[ANCHORS.length - 1][0]) return 1;
  for (let i = 0; i < ANCHORS.length - 1; i++) {
    const [y0, f0] = ANCHORS[i];
    const [y1, f1] = ANCHORS[i + 1];
    if (year >= y0 && year <= y1) {
      return f0 + ((year - y0) / (y1 - y0)) * (f1 - f0);
    }
  }
  return 1;
}

function fracToYear(frac: number, domStart: number, domEnd: number, weighted: boolean): number {
  const f = Math.max(0, Math.min(1, frac));
  if (!weighted || domStart !== -3000 || domEnd !== 2026) {
    return Math.round(domStart + f * (domEnd - domStart));
  }
  for (let i = 0; i < ANCHORS.length - 1; i++) {
    const [y0, f0] = ANCHORS[i];
    const [y1, f1] = ANCHORS[i + 1];
    if (f >= f0 && f <= f1) {
      return Math.round(y0 + ((f - f0) / (f1 - f0)) * (y1 - y0));
    }
  }
  return 2026;
}

export const TimelineDock: React.FC<TimelineDockProps> = ({ bins, totalMatched }) => {
  const chartRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const chartInst = useRef<echarts.ECharts | null>(null);
  const [metric, setMetric] = useState<'count' | 'casualties'>('count');
  const [dragging, setDragging] = useState<'start' | 'end' | 'window' | null>(null);
  const dragOrigin = useRef<{ x: number; start: number; end: number }>({ x: 0, start: -3000, end: 2026 });

  const {
    uiTheme,
    startYear,
    endYear,
    timelineDomainStart,
    timelineDomainEnd,
    timelineScale,
    isPlaying,
    playbackSpeedYearsPerSec,
    setTimeRange,
    setTimelineDomain,
    setTimelineScale,
    setPlaying,
    setPlaybackSpeed,
  } = useWorkbenchStore();

  const weighted = timelineScale === 'era_weighted';

  // Playback animation loop
  useEffect(() => {
    if (!isPlaying) return;
    let lastTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      const st = useWorkbenchStore.getState();
      const span = Math.max(1, st.endYear - st.startYear);
      const step = Math.max(1, Math.round(st.playbackSpeedYearsPerSec * dt));
      if (st.endYear + step >= st.timelineDomainEnd) {
        st.setTimeRange(st.timelineDomainStart, Math.min(st.timelineDomainEnd, st.timelineDomainStart + span));
      } else {
        st.setTimeRange(st.startYear + step, st.endYear + step);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Render embedded ECharts histogram
  useEffect(() => {
    if (!chartRef.current) return;
    if (!chartInst.current) {
      chartInst.current = echarts.init(chartRef.current);
    }
    const inst = chartInst.current;
    const onResize = () => inst.resize();
    window.addEventListener('resize', onResize);

    const data = bins.map((b) => ({
      value: metric === 'count' ? b.conflict_count : Math.log10(b.casualties_sum + 1),
      raw: b,
    }));

    const isLight = uiTheme === 'light';
    inst.setOption({
      animation: false,
      grid: { left: 0, right: 0, top: 6, bottom: 0 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: isLight ? 'rgba(255,255,255,0.98)' : 'rgba(9,13,22,0.95)',
        borderColor: isLight ? '#cbd5e1' : '#334155',
        textStyle: { color: isLight ? '#0f172a' : '#e2e8f0', fontSize: 11 },
        formatter: (params: any) => {
          const item = params?.[0]?.data?.raw as HistogramBin | undefined;
          if (!item) return '';
          return `
            <div style="font-family:JetBrains Mono,monospace">
              <b>${formatYear(item.start_year)} – ${formatYear(item.end_year)}</b><br/>
              Conflicts: <span style="color:${isLight ? '#b45309' : '#fbbf24'}">${item.conflict_count}</span> (${item.war_count} wars)<br/>
              Est. Fatalities: <span style="color:${isLight ? '#be123c' : '#f87171'}">${formatNumber(item.casualties_sum)}</span>
            </div>
          `;
        },
      },
      xAxis: {
        type: 'category',
        show: false,
        data: bins.map((b) => `${b.start_year}`),
      },
      yAxis: {
        type: 'value',
        show: false,
      },
      series: [
        {
          type: 'bar',
          barCategoryGap: '15%',
          data: data.map((d) => ({
            value: d.value,
            raw: d.raw,
            itemStyle: {
              color:
                d.raw.end_year >= startYear && d.raw.start_year <= endYear
                  ? metric === 'count'
                    ? isLight
                      ? 'rgba(217, 119, 6, 0.78)'
                      : 'rgba(245, 158, 11, 0.72)'
                    : 'rgba(225, 29, 72, 0.75)'
                  : isLight
                  ? 'rgba(148, 163, 184, 0.45)'
                  : 'rgba(71, 85, 105, 0.35)',
              borderRadius: [2, 2, 0, 0],
            },
          })),
        },
      ],
    });

    return () => {
      window.removeEventListener('resize', onResize);
    };
  }, [bins, metric, startYear, endYear, uiTheme]);

  useEffect(() => {
    return () => {
      chartInst.current?.dispose();
      chartInst.current = null;
    };
  }, []);

  // Dragging handles
  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      if (!trackRef.current) return;
      const rect = trackRef.current.getBoundingClientRect();
      const frac = (e.clientX - rect.left) / rect.width;
      const yr = fracToYear(frac, timelineDomainStart, timelineDomainEnd, weighted);

      if (dragging === 'start') {
        setTimeRange(Math.min(yr, endYear), endYear);
      } else if (dragging === 'end') {
        setTimeRange(startYear, Math.max(yr, startYear));
      } else if (dragging === 'window') {
        const dxFrac = (e.clientX - dragOrigin.current.x) / rect.width;
        const startF = yearToFrac(dragOrigin.current.start, timelineDomainStart, timelineDomainEnd, weighted);
        const endF = yearToFrac(dragOrigin.current.end, timelineDomainStart, timelineDomainEnd, weighted);
        const widthF = endF - startF;
        let nextStartF = Math.max(0, Math.min(1 - widthF, startF + dxFrac));
        let nextEndF = nextStartF + widthF;
        setTimeRange(
          fracToYear(nextStartF, timelineDomainStart, timelineDomainEnd, weighted),
          fracToYear(nextEndF, timelineDomainStart, timelineDomainEnd, weighted)
        );
      }
    };
    const onUp = () => setDragging(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging, startYear, endYear, timelineDomainStart, timelineDomainEnd, weighted, setTimeRange]);

  const leftPct = yearToFrac(startYear, timelineDomainStart, timelineDomainEnd, weighted) * 100;
  const rightPct = yearToFrac(endYear, timelineDomainStart, timelineDomainEnd, weighted) * 100;

  const ticks = useMemo(() => {
    if (weighted && timelineDomainStart === -3000 && timelineDomainEnd === 2026) {
      return [-3000, -1200, 1, 500, 1500, 1789, 1914, 2026];
    }
    const step = Math.max(1, Math.round((timelineDomainEnd - timelineDomainStart) / 6));
    const arr: number[] = [];
    for (let y = timelineDomainStart; y <= timelineDomainEnd; y += step) arr.push(y);
    if (arr[arr.length - 1] !== timelineDomainEnd) arr.push(timelineDomainEnd);
    return arr;
  }, [weighted, timelineDomainStart, timelineDomainEnd]);

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(playbackSpeedYearsPerSec);
    setPlaybackSpeed(SPEEDS[(idx + 1) % SPEEDS.length]);
  };

  const handlePlayToggle = () => {
    if (!isPlaying && endYear - startYear > 1500) {
      // Narrow window automatically to a 50-year moving spotlight when pressing play from full history
      setTimeRange(-500, -450);
    }
    setPlaying(!isPlaying);
  };

  return (
    <div className="bg-slate-950/95 border-t border-slate-800/90 px-4 pt-2.5 pb-3 select-none backdrop-blur-md">
      {/* Top Row: Controls, Active Range, Era Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <button
            onClick={handlePlayToggle}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              isPlaying
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700'
            }`}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : 'Play History'}</span>
          </button>

          <button
            onClick={cycleSpeed}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] font-mono-num text-slate-300 cursor-pointer"
            title="Cycle playback speed"
          >
            <FastForward className="w-3 h-3 text-amber-400" />
            {playbackSpeedYearsPerSec}y/s
          </button>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-xs">
            <input
              type="number"
              value={startYear}
              onChange={(e) => setTimeRange(Number(e.target.value), endYear)}
              className="w-16 bg-transparent font-mono-num text-amber-300 text-center focus:outline-none"
              title="Start Year (negative = BCE)"
            />
            <span className="text-slate-600">→</span>
            <input
              type="number"
              value={endYear}
              onChange={(e) => setTimeRange(startYear, Number(e.target.value))}
              className="w-16 bg-transparent font-mono-num text-amber-300 text-center focus:outline-none"
              title="End Year"
            />
            <span className="text-[11px] text-slate-400 hidden sm:inline pl-1 border-l border-slate-800">
              {formatYear(startYear)} – {formatYear(endYear)}
            </span>
          </div>

          <span className="text-[11px] text-slate-400 font-mono-num hidden md:inline">
            {totalMatched.toLocaleString()} matches
          </span>
        </div>

        {/* Era Quick-Jump Pills & Scale Switcher */}
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {ERA_PRESETS.map((era) => {
            const active = startYear === era.start && endYear === era.end;
            return (
              <button
                key={era.id}
                onClick={() => {
                  setPlaying(false);
                  setTimeRange(era.start, era.end);
                  if (era.id === 'all') setTimelineDomain(-3000, 2026);
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                    : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {era.label}
              </button>
            );
          })}

          <div className="h-4 w-px bg-slate-800 mx-1" />

          <button
            onClick={() => setMetric((m) => (m === 'count' ? 'casualties' : 'count'))}
            className="px-2 py-1 rounded-md bg-slate-900 border border-slate-800 text-[11px] text-slate-300 hover:text-white cursor-pointer"
            title="Toggle histogram metric"
          >
            Chart: {metric === 'count' ? 'Volume' : 'Fatalities'}
          </button>

          <button
            onClick={() =>
              setTimelineScale(timelineScale === 'era_weighted' ? 'linear' : 'era_weighted')
            }
            className="px-2 py-1 rounded-md bg-slate-900 border border-slate-800 text-[11px] text-slate-300 hover:text-white cursor-pointer"
            title="Toggle Era-Weighted vs Linear timeline scale"
          >
            {timelineScale === 'era_weighted' ? 'Era Scale' : 'Linear'}
          </button>

          <button
            onClick={() => setTimelineDomain(startYear, endYear)}
            className="p-1.5 rounded-md bg-slate-900 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
            title="Zoom timeline to active window"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          {(timelineDomainStart !== -3000 || timelineDomainEnd !== 2026) && (
            <button
              onClick={() => setTimelineDomain(-3000, 2026)}
              className="p-1.5 rounded-md bg-slate-900 border border-slate-800 text-amber-400 hover:text-amber-300 cursor-pointer"
              title="Reset timeline zoom to full 3000 BCE – 2026 CE"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Interactive Histogram + Dual-Range Scrubber Track */}
      <div className="relative h-14 w-full" ref={trackRef}>
        <div ref={chartRef} className="absolute inset-0 w-full h-11" />

        {/* Selected Interval Brush Overlay */}
        <div
          onMouseDown={(e) => {
            dragOrigin.current = { x: e.clientX, start: startYear, end: endYear };
            setDragging('window');
          }}
          className="absolute top-0 h-11 bg-amber-500/12 border-x-2 border-amber-400 cursor-grab active:cursor-grabbing"
          style={{
            left: `${leftPct}%`,
            width: `${Math.max(0.8, rightPct - leftPct)}%`,
          }}
        />

        {/* Left Handle */}
        <div
          onMouseDown={(e) => {
            e.stopPropagation();
            setDragging('start');
          }}
          className="absolute top-1.5 -translate-x-1/2 w-3 h-8 rounded bg-amber-400 hover:bg-amber-300 border border-slate-950 shadow-lg cursor-ew-resize z-10"
          style={{ left: `${leftPct}%` }}
          title={`Start: ${formatYear(startYear)}`}
        />

        {/* Right Handle */}
        <div
          onMouseDown={(e) => {
            e.stopPropagation();
            setDragging('end');
          }}
          className="absolute top-1.5 -translate-x-1/2 w-3 h-8 rounded bg-amber-400 hover:bg-amber-300 border border-slate-950 shadow-lg cursor-ew-resize z-10"
          style={{ left: `${rightPct}%` }}
          title={`End: ${formatYear(endYear)}`}
        />

        {/* Axis Ticks */}
        <div className="absolute bottom-0 inset-x-0 flex justify-between text-[10px] font-mono-num text-slate-500 pointer-events-none">
          {ticks.map((t) => (
            <span key={t}>{formatYear(t)}</span>
          ))}
        </div>
      </div>
    </div>
  );
};
