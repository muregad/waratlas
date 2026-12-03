import { CONFLICT_TYPES, ERAS, hexToRgba } from '../theme/palette';

export function formatYear(year: number, precision?: string): string {
  const prefix = precision === 'circa' || precision === 'century' ? 'c. ' : '';
  if (year < 0) return `${prefix}${Math.abs(year)} BCE`;
  if (year === 0) return `${prefix}1 BCE`;
  return `${prefix}${year} CE`;
}

/** Compact year for axes: "3000 BC", "1453". */
export function formatYearShort(year: number): string {
  if (year < 0) return `${Math.abs(year)} BC`;
  if (year === 0) return '1 BC';
  return String(year);
}

export function formatYearRange(
  startYear: number,
  endYear: number,
  startPrecision?: string,
  endPrecision?: string
): string {
  if (startYear === endYear) {
    return formatYear(startYear, startPrecision);
  }
  // Collapse the era suffix when both ends share it: "1914 – 1918 CE"
  if (startYear > 0 && endYear > 0 && !startPrecision?.match(/circa|century/) && !endPrecision?.match(/circa|century/)) {
    return `${startYear} – ${endYear} CE`;
  }
  return `${formatYear(startYear, startPrecision)} – ${formatYear(endYear, endPrecision)}`;
}

/** Parse "500 BCE", "500 BC", "-500", "1453", "1453 CE" into a signed year. */
export function parseYearInput(raw: string): number | null {
  const s = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!s) return null;
  const m = s.match(/^(-?\d{1,4})\s*(BCE|BC|CE|AD)?$/);
  if (!m) return null;
  let y = Number(m[1]);
  if (m[2] === 'BCE' || m[2] === 'BC') y = -Math.abs(y);
  return y;
}

export function formatNumber(n?: number | null): string {
  if (n === null || n === undefined) return 'Unknown';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 1 : 2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 100_000 ? 0 : 1)}k`;
  return n.toLocaleString();
}

export function humanize(s?: string | null): string {
  if (!s) return '';
  return s.replace(/_/g, ' ');
}

export function durationLabel(startYear: number, endYear: number, durationDays?: number | null): string {
  if (durationDays != null && durationDays > 0 && durationDays < 365) {
    if (durationDays < 2) return '1 day';
    if (durationDays < 60) return `${durationDays} days`;
    return `${Math.round(durationDays / 30)} months`;
  }
  const yrs = Math.max(0, endYear - startYear);
  if (yrs === 0) return '< 1 year';
  return `${yrs} year${yrs === 1 ? '' : 's'}`;
}

/**
 * Legacy colour API kept for compatibility (dark-theme variant).
 * Prefer `primaryTypeColor(types, theme)` from theme/palette.
 */
export const CONFLICT_TYPE_COLORS: Record<string, { hex: string; rgba: [number, number, number, number]; label: string }> =
  Object.fromEntries(
    Object.entries(CONFLICT_TYPES).map(([k, v]) => [k, { hex: v.dark, rgba: hexToRgba(v.dark, 220), label: v.label }])
  );

export function getTypeColor(types?: string[]) {
  const primary = types?.[0] || 'other';
  return CONFLICT_TYPE_COLORS[primary] || CONFLICT_TYPE_COLORS.other;
}

export const ERA_PRESETS = [
  { id: 'all', label: 'All History', start: -3000, end: 2026 },
  ...ERAS.map((e) => ({ id: e.id, label: e.label, start: e.start, end: e.end })),
];

export function formatMetricLabel(metric: string): string {
  const map: Record<string, string> = {
    total_deaths: 'Total Deaths',
    military_deaths: 'Military Deaths',
    civilian_deaths: 'Civilian Deaths',
    displaced: 'Displaced',
    force_size_a: 'Force Size (Side A)',
    force_size_b: 'Force Size (Side B)',
  };
  return map[metric] || metric.replace(/_/g, ' ');
}
