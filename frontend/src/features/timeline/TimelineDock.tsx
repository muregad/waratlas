import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Repeat, RotateCcw, ZoomIn } from 'lucide-react';
import { Button, IconButton, Segmented } from '../../components/ui';
import { ERAS } from '../../theme/palette';
import type { HistogramBin } from '../../types/conflict';
import {
  DOMAIN_END,
  DOMAIN_START,
  useWB,
  wb,
  type TimelineScale,
} from '../../store/useWorkbenchStore';
import { formatNumber, formatYear, formatYearShort, parseYearInput } from '../../utils/format';
import { fracToYear, makeTicks, yearToFrac, type TimeScale } from './timeScale';

interface TimelineDockProps {
  bins: HistogramBin[];
  scale: TimeScale;
}

const SPEED_OPTIONS = [
  { value: '5', label: '5y/s' },
  { value: '15', label: '15y/s' },
  { value: '50', label: '50y/s' },
  { value: '150', label: '150y/s' },
];

const YearInput: React.FC<{
  year: number;
  ariaLabel: string;
  onCommit: (y: number) => void;
}> = ({ year, ariaLabel, onCommit }) => {
  const [draft, setDraft] = useState(() => formatYear(year));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(formatYear(year));
  }, [year, focused]);

  const commit = () => {
    const parsed = parseYearInput(draft);
    if (parsed !== null && parsed >= -4000 && parsed <= 2030) {
      onCommit(parsed);
      setDraft(formatYear(parsed));
    } else {
      setDraft(formatYear(year));
    }
  };

  return (
    <input
      type="text"
      value={draft}
      aria-label={ariaLabel}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(formatYear(year));
          e.currentTarget.blur();
        }
      }}
      title='Enter year, e.g. "500 BCE", "-500", or "1914"'
      className="w-[82px] h-6 px-1.5 rounded bg-surface-3/70 hover:bg-surface-3 border border-transparent focus:border-brass focus:bg-surface-2 font-num text-[11px] font-semibold text-ink text-center focus:outline-none"
    />
  );
};

export const TimelineDock: React.FC<TimelineDockProps> = ({ bins, scale }) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [metric, setMetric] = useState<'count' | 'casualties'>('count');
  const [hoverState, setHoverState] = useState<{
    frac: number;
    year: number;
    bin: HistogramBin | null;
  } | null>(null);

  const dragRef = useRef<{
    mode: 'start' | 'end' | 'window' | 'create';
    originX: number;
    originStart: number;
    originEnd: number;
    anchorYear: number;
  } | null>(null);

  const {
    uiTheme,
    startYear,
    endYear,
    temporalMode,
    timelineDomainStart,
    timelineDomainEnd,
    timelineScale,
    isPlaying,
    playbackLoop,
    playbackSpeedYearsPerSec,
  } = useWB((s) => ({
    uiTheme: s.uiTheme,
    startYear: s.startYear,
    endYear: s.endYear,
    temporalMode: s.temporalMode,
    timelineDomainStart: s.timelineDomainStart,
    timelineDomainEnd: s.timelineDomainEnd,
    timelineScale: s.timelineScale,
    isPlaying: s.isPlaying,
    playbackLoop: s.playbackLoop,
    playbackSpeedYearsPerSec: s.playbackSpeedYearsPerSec,
  }));

  const isZoomed = timelineDomainStart !== DOMAIN_START || timelineDomainEnd !== DOMAIN_END;

  // Smooth RAF playback loop with sub-year accumulator so slow speeds (5y/s) advance smoothly
  useEffect(() => {
    if (!isPlaying) return;
    let lastTs = performance.now();
    let acc = 0;
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const st = wb();
      acc += st.playbackSpeedYearsPerSec * dt;
      const step = Math.trunc(acc);
      if (step >= 1) {
        acc -= step;
        const span = Math.max(1, st.endYear - st.startYear);
        if (st.endYear + step > st.timelineDomainEnd) {
          if (st.playbackLoop) {
            st.setTimeRange(
              st.timelineDomainStart,
              Math.min(st.timelineDomainEnd, st.timelineDomainStart + span)
            );
          } else {
            st.setTimeRange(st.timelineDomainEnd - span, st.timelineDomainEnd);
            st.setPlaying(false);
            return;
          }
        } else {
          st.setTimeRange(st.startYear + step, st.endYear + step);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const handlePlayToggle = () => {
    const st = wb();
    if (!st.isPlaying) {
      const domainSpan = Math.max(1, st.timelineDomainEnd - st.timelineDomainStart);
      if (st.endYear - st.startYear > domainSpan * 0.85) {
        // Start a 100-year moving window from the start of the current view
        const win = Math.max(10, Math.min(100, Math.round(domainSpan * 0.08)));
        st.setTimeRange(st.startYear, Math.min(st.timelineDomainEnd, st.startYear + win));
      }
    }
    st.setPlaying(!st.isPlaying);
  };

  // Precompute SVG bar geometry in normalized [0..1000] x [0..100] viewBox
  const barGeoms = useMemo(() => {
    let maxVal = 1;
    const vals = bins.map((b) =>
      metric === 'count' ? b.conflict_count : Math.log10((b.casualties_sum || 0) + 1)
    );
    for (const v of vals) if (v > maxVal) maxVal = v;

    return bins.map((b, i) => {
      const f0 = yearToFrac(b.start_year, scale);
      const f1 = yearToFrac(b.end_year + 1, scale);
      const x = f0 * 1000;
      const w = Math.max(1.5, (f1 - f0) * 1000 - 1.2);
      const h = vals[i] > 0 ? Math.max(5, (vals[i] / maxVal) * 92) : 0;
      const inWindow = b.end_year >= startYear && b.start_year <= endYear;
      return { bin: b, x, w, h, inWindow };
    });
  }, [bins, metric, scale, startYear, endYear]);

  const ticks = useMemo(() => makeTicks(scale, 9), [scale]);

  const leftPct = yearToFrac(startYear, scale) * 100;
  const rightPct = yearToFrac(endYear, scale) * 100;
  const brushWidthPct = Math.max(0.5, rightPct - leftPct);

  // Visible era bands clipped to current domain
  const visibleEras = useMemo(() => {
    const [d0, d1] = scale.domain;
    return ERAS.map((era) => {
      const s = Math.max(d0, era.start);
      const e = Math.min(d1, era.end);
      if (e <= s) return null;
      const f0 = yearToFrac(s, scale) * 100;
      const f1 = yearToFrac(e, scale) * 100;
      return {
        ...era,
        left: f0,
        width: f1 - f0,
        active: startYear === era.start && endYear === era.end,
      };
    }).filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [scale, startYear, endYear]);

  // Pointer scrubbing / brushing handlers
  const clientXToFrac = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width)));
  };

  const beginDrag = (
    e: React.PointerEvent,
    mode: 'start' | 'end' | 'window' | 'create'
  ) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const frac = clientXToFrac(e.clientX);
    const anchorYear = fracToYear(frac, scale);
    dragRef.current = {
      mode,
      originX: e.clientX,
      originStart: startYear,
      originEnd: endYear,
      anchorYear,
    };
    if (mode === 'create') {
      wb().setTimeRange(anchorYear, anchorYear);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const frac = clientXToFrac(e.clientX);
    const yr = fracToYear(frac, scale);
    const hitBin =
      bins.find((b) => yr >= b.start_year && yr <= b.end_year) || null;
    setHoverState({ frac, year: yr, bin: hitBin });

    const d = dragRef.current;
    if (!d || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();

    if (d.mode === 'start') {
      wb().setTimeRange(Math.min(yr, endYear), endYear);
    } else if (d.mode === 'end') {
      wb().setTimeRange(startYear, Math.max(yr, startYear));
    } else if (d.mode === 'create') {
      wb().setTimeRange(d.anchorYear, yr);
    } else if (d.mode === 'window') {
      const dxFrac = (e.clientX - d.originX) / Math.max(1, rect.width);
      const sF = yearToFrac(d.originStart, scale);
      const eF = yearToFrac(d.originEnd, scale);
      const wF = eF - sF;
      const nextSF = Math.max(0, Math.min(1 - wF, sF + dxFrac));
      wb().setTimeRange(
        fracToYear(nextSF, scale),
        fracToYear(nextSF + wF, scale)
      );
    }
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const nudgeHandle = (which: 'start' | 'end', e: React.KeyboardEvent) => {
    let delta = 0;
    const step = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowLeft') delta = -step;
    else if (e.key === 'ArrowRight') delta = step;
    else if (e.key === 'PageDown') delta = -100;
    else if (e.key === 'PageUp') delta = 100;
    if (!delta) return;
    e.preventDefault();
    if (which === 'start') {
      wb().setTimeRange(
        Math.max(timelineDomainStart, Math.min(endYear, startYear + delta)),
        endYear
      );
    } else {
      wb().setTimeRange(
        startYear,
        Math.min(timelineDomainEnd, Math.max(startYear, endYear + delta))
      );
    }
  };

  return (
    <section
      aria-label="Historical timeline and range scrubber"
      className="shrink-0 bg-surface paper border-t border-line px-3.5 pt-2 pb-2.5 select-none z-25"
    >
      {/* Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
        {/* Left: Playback + Year Interval + Temporal Mode */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <Button
            variant={isPlaying ? 'primary' : 'subtle'}
            size="xs"
            icon={isPlaying ? Pause : Play}
            onClick={handlePlayToggle}
            title="Play / pause historical chronicle (Space)"
          >
            {isPlaying ? 'Pause' : 'Play'}
          </Button>

          <Segmented
            ariaLabel="Playback speed"
            value={String(playbackSpeedYearsPerSec)}
            options={SPEED_OPTIONS}
            onChange={(v) => wb().setPlaybackSpeed(Number(v))}
          />

          <IconButton
            label={playbackLoop ? 'Loop playback enabled' : 'Loop playback disabled'}
            size="xs"
            active={playbackLoop}
            onClick={() => wb().setPlaybackLoop(!playbackLoop)}
          >
            <Repeat className="w-3 h-3" />
          </IconButton>

          <div className="h-4 w-px bg-line mx-0.5" />

          <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-surface-2 border border-line shadow-card">
            <YearInput
              year={startYear}
              ariaLabel="Start year"
              onCommit={(y) => wb().setTimeRange(y, Math.max(y, endYear))}
            />
            <span className="text-ink-faint text-[11px]">–</span>
            <YearInput
              year={endYear}
              ariaLabel="End year"
              onCommit={(y) => wb().setTimeRange(Math.min(startYear, y), y)}
            />
          </div>

          <Segmented
            ariaLabel="Temporal filter mode"
            value={temporalMode}
            options={[
              { value: 'active', label: 'Active in span', title: 'Conflicts overlapping window' },
              { value: 'started', label: 'Started', title: 'Conflicts that began in window' },
            ]}
            onChange={(v) => wb().setFilterField('temporalMode', v)}
          />
        </div>

        {/* Right: Metric, Scale & Zoom */}
        <div className="flex items-center gap-1.5">
          <Segmented
            ariaLabel="Histogram metric"
            value={metric}
            options={[
              { value: 'count', label: 'Volume' },
              { value: 'casualties', label: 'Fatalities' },
            ]}
            onChange={(v) => setMetric(v)}
          />

          <Segmented<TimelineScale>
            ariaLabel="Timeline scale"
            value={timelineScale}
            options={[
              { value: 'era_weighted', label: 'Era Scale' },
              { value: 'linear', label: 'Linear' },
            ]}
            onChange={(v) => wb().setTimelineScale(v)}
          />

          <IconButton
            label="Zoom timeline to selected brush"
            size="xs"
            variant="subtle"
            disabled={endYear - startYear < 5}
            onClick={() => wb().setTimelineDomain(startYear, endYear)}
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </IconButton>

          {(isZoomed || startYear !== DOMAIN_START || endYear !== DOMAIN_END) && (
            <IconButton
              label="Reset timeline to 3000 BCE – 2026 CE"
              size="xs"
              variant="brass"
              onClick={() => {
                wb().setPlaying(false);
                wb().setTimelineDomain(DOMAIN_START, DOMAIN_END);
                wb().setTimeRange(DOMAIN_START, DOMAIN_END);
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </IconButton>
          )}
        </div>
      </div>

      {/* Clickable Historical Era Ribbon */}
      <div className="relative h-4.5 w-full mb-1 rounded overflow-hidden border border-line/80 bg-surface-2 flex">
        {visibleEras.map((era) => (
          <button
            key={era.id}
            type="button"
            onClick={() => {
              wb().setPlaying(false);
              if (era.active) {
                wb().setTimeRange(DOMAIN_START, DOMAIN_END);
              } else {
                wb().setTimeRange(era.start, era.end);
              }
            }}
            style={{
              left: `${era.left}%`,
              width: `${era.width}%`,
              backgroundColor:
                uiTheme === 'light'
                  ? `color-mix(in srgb, ${era.light} ${era.active ? '45%' : '20%'}, transparent)`
                  : `color-mix(in srgb, ${era.dark} ${era.active ? '65%' : '32%'}, transparent)`,
            }}
            title={`${era.label} (${formatYear(era.start)} – ${formatYear(era.end)}) — click to select`}
            className={`absolute inset-y-0 border-r border-line/70 last:border-r-0 flex items-center justify-center px-1 text-[9.5px] smallcaps font-semibold transition-colors overflow-hidden ${
              era.active ? 'text-ink ring-1 ring-inset ring-brass' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {era.width > 7 && <span className="truncate">{era.width > 14 ? era.label : era.short}</span>}
          </button>
        ))}
      </div>

      {/* Aligned SVG Histogram + Brush Scrubber + Ticks */}
      <div
        ref={trackRef}
        onPointerDown={(e) => beginDrag(e, 'create')}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => {
          if (!dragRef.current) setHoverState(null);
        }}
        className="relative h-14 w-full cursor-crosshair touch-none"
      >
        {/* Histogram Bars (aligned 1:1 with yearToFrac) */}
        <svg
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
          className="absolute inset-x-0 top-0 w-full h-10 overflow-visible pointer-events-none"
        >
          {barGeoms.map(({ bin, x, w, h, inWindow }, i) =>
            h > 0 ? (
              <rect
                key={`${bin.start_year}-${i}`}
                x={x}
                y={100 - h}
                width={w}
                height={h}
                rx={1.5}
                fill={
                  inWindow
                    ? metric === 'count'
                      ? 'var(--wa-brass)'
                      : 'var(--wa-casualty)'
                    : 'var(--wa-line-strong)'
                }
                fillOpacity={inWindow ? 0.85 : 0.42}
              />
            ) : null
          )}
        </svg>

        {/* Dimmed outside-brush curtains */}
        {leftPct > 0.2 && (
          <div
            className="pointer-events-none absolute top-0 h-10 bg-canvas/35"
            style={{ left: 0, width: `${leftPct}%` }}
          />
        )}
        {rightPct < 99.8 && (
          <div
            className="pointer-events-none absolute top-0 h-10 bg-canvas/35"
            style={{ left: `${rightPct}%`, width: `${100 - rightPct}%` }}
          />
        )}

        {/* Active Brush Window */}
        <div
          onPointerDown={(e) => beginDrag(e, 'window')}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (isZoomed) {
              wb().setTimelineDomain(DOMAIN_START, DOMAIN_END);
            } else if (endYear - startYear >= 5) {
              wb().setTimelineDomain(startYear, endYear);
            }
          }}
          title="Drag to pan window · Double-click to zoom timeline"
          className="absolute top-0 h-10 bg-brass/12 border-y border-brass/55 cursor-grab active:cursor-grabbing"
          style={{ left: `${leftPct}%`, width: `${brushWidthPct}%` }}
        />

        {/* Start Handle (Accessible Slider) */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Timeline start year"
          aria-valuemin={timelineDomainStart}
          aria-valuemax={endYear}
          aria-valuenow={startYear}
          aria-valuetext={formatYear(startYear)}
          onPointerDown={(e) => beginDrag(e, 'start')}
          onKeyDown={(e) => nudgeHandle('start', e)}
          style={{ left: `${leftPct}%` }}
          className="absolute top-0 -translate-x-1/2 h-10 w-3 flex items-center justify-center cursor-ew-resize z-10 group"
        >
          <span className="w-2 h-7 rounded-sm bg-brass group-hover:bg-accent border border-surface-2 shadow-card flex items-center justify-center transition-colors">
            <span className="w-0.5 h-3 bg-surface-2/80 rounded-full" />
          </span>
        </div>

        {/* End Handle (Accessible Slider) */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Timeline end year"
          aria-valuemin={startYear}
          aria-valuemax={timelineDomainEnd}
          aria-valuenow={endYear}
          aria-valuetext={formatYear(endYear)}
          onPointerDown={(e) => beginDrag(e, 'end')}
          onKeyDown={(e) => nudgeHandle('end', e)}
          style={{ left: `${rightPct}%` }}
          className="absolute top-0 -translate-x-1/2 h-10 w-3 flex items-center justify-center cursor-ew-resize z-10 group"
        >
          <span className="w-2 h-7 rounded-sm bg-brass group-hover:bg-accent border border-surface-2 shadow-card flex items-center justify-center transition-colors">
            <span className="w-0.5 h-3 bg-surface-2/80 rounded-full" />
          </span>
        </div>

        {/* Hover Scrubber Hairline & Tooltip */}
        {hoverState && (
          <>
            <div
              className="pointer-events-none absolute top-0 h-10 w-px bg-ink/55 z-15"
              style={{ left: `${hoverState.frac * 100}%` }}
            />
            <div
              className="pointer-events-none absolute -top-8 z-30 px-2 py-1 rounded-md bg-surface-2 border border-line shadow-float text-[10.5px] font-num text-ink whitespace-nowrap"
              style={{
                left: `${Math.min(92, Math.max(8, hoverState.frac * 100))}%`,
                transform: 'translateX(-50%)',
              }}
            >
              {hoverState.bin ? (
                <>
                  <span className="font-semibold text-brass">
                    {formatYear(hoverState.bin.start_year)} – {formatYear(hoverState.bin.end_year)}
                  </span>
                  <span className="text-ink-muted">
                    {' '}
                    · {hoverState.bin.conflict_count} conflicts ·{' '}
                  </span>
                  <span className="text-casualty">
                    {formatNumber(hoverState.bin.casualties_sum)} deaths
                  </span>
                </>
              ) : (
                <span className="font-semibold text-brass">{formatYear(hoverState.year)}</span>
              )}
            </div>
          </>
        )}

        {/* Baseline + Positioned Ticks */}
        <div className="pointer-events-none absolute top-10 inset-x-0 border-t border-line h-4">
          {ticks.map((t) => {
            const pct = yearToFrac(t, scale) * 100;
            const align =
              pct < 3 ? 'translate-x-0' : pct > 97 ? '-translate-x-full' : '-translate-x-1/2';
            return (
              <div
                key={t}
                style={{ left: `${pct}%` }}
                className="absolute top-0 flex flex-col items-start"
              >
                <span className="w-px h-1 bg-line-strong -translate-x-1/2" />
                <span className={`text-[9.5px] font-num text-ink-faint leading-none mt-0.5 whitespace-nowrap ${align}`}>
                  {formatYearShort(t)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
