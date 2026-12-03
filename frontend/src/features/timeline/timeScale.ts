/**
 * Shared timeline scale math. The era-weighted scale gives ancient and modern
 * history comparable visual space using a piecewise-linear mapping. The
 * histogram, brush, ticks and era bands MUST all use these functions so they
 * stay aligned.
 */
import { FULL_DOMAIN } from '../../theme/palette';

export const ERA_ANCHORS: [number, number][] = [
  [-3000, 0.0],
  [-1200, 0.12],
  [500, 0.28],
  [1500, 0.48],
  [1789, 0.65],
  [1914, 0.82],
  [2026, 1.0],
];

export interface TimeScale {
  domain: [number, number];
  weighted: boolean;
}

/** Era weighting is only meaningful on the full domain. */
export function isWeightedActive(scale: TimeScale): boolean {
  return scale.weighted && scale.domain[0] === FULL_DOMAIN[0] && scale.domain[1] === FULL_DOMAIN[1];
}

export function yearToFrac(year: number, scale: TimeScale): number {
  const [d0, d1] = scale.domain;
  if (!isWeightedActive(scale)) {
    return clamp01((year - d0) / Math.max(1, d1 - d0));
  }
  if (year <= ERA_ANCHORS[0][0]) return 0;
  if (year >= ERA_ANCHORS[ERA_ANCHORS.length - 1][0]) return 1;
  for (let i = 0; i < ERA_ANCHORS.length - 1; i++) {
    const [y0, f0] = ERA_ANCHORS[i];
    const [y1, f1] = ERA_ANCHORS[i + 1];
    if (year >= y0 && year <= y1) return f0 + ((year - y0) / (y1 - y0)) * (f1 - f0);
  }
  return 1;
}

export function fracToYear(frac: number, scale: TimeScale): number {
  const f = clamp01(frac);
  const [d0, d1] = scale.domain;
  if (!isWeightedActive(scale)) {
    return Math.round(d0 + f * (d1 - d0));
  }
  for (let i = 0; i < ERA_ANCHORS.length - 1; i++) {
    const [y0, f0] = ERA_ANCHORS[i];
    const [y1, f1] = ERA_ANCHORS[i + 1];
    if (f >= f0 && f <= f1) return Math.round(y0 + ((f - f0) / (f1 - f0)) * (y1 - y0));
  }
  return d1;
}

/**
 * Bin edges uniformly spaced in *fraction* space, so each histogram bar has
 * equal on-screen width regardless of scale. Returns strictly ascending,
 * de-duplicated integer years (n+1 edges for n bins, fewer if collapsed).
 */
export function makeEdges(scale: TimeScale, bins: number): number[] {
  const out: number[] = [];
  for (let i = 0; i <= bins; i++) {
    const y = i === bins ? scale.domain[1] + 1 : fracToYear(i / bins, scale);
    if (!out.length || y > out[out.length - 1]) out.push(y);
  }
  return out;
}

/** "Nice" tick years for the current scale. */
export function makeTicks(scale: TimeScale, maxTicks: number): number[] {
  if (isWeightedActive(scale)) {
    const all = [-3000, -2000, -1200, -500, 1, 500, 1000, 1500, 1789, 1914, 2026];
    if (maxTicks >= all.length) return all;
    return [-3000, -1200, 1, 500, 1500, 1789, 1914, 2026].slice(0, Math.max(2, maxTicks));
  }
  const [d0, d1] = scale.domain;
  const span = Math.max(1, d1 - d0);
  const raw = span / Math.max(1, maxTicks - 1);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  const ticks: number[] = [];
  for (let y = Math.ceil(d0 / step) * step; y <= d1; y += step) ticks.push(y);
  return ticks;
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}
