export function formatYear(year: number, precision?: string): string {
  const prefix = precision === 'circa' || precision === 'century' ? 'c. ' : '';
  if (year < 0) return `${prefix}${Math.abs(year)} BCE`;
  if (year === 0) return `${prefix}1 BCE`;
  return `${prefix}${year} CE`;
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
  const s = formatYear(startYear, startPrecision);
  const e = formatYear(endYear, endPrecision);
  return `${s} – ${e}`;
}

export function formatNumber(n?: number | null): string {
  if (n === null || n === undefined) return 'Unknown';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 1 : 2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 100_000 ? 0 : 1)}k`;
  return n.toLocaleString();
}

export const CONFLICT_TYPE_COLORS: Record<string, { hex: string; rgba: [number, number, number, number]; label: string }> = {
  interstate: { hex: '#EF4444', rgba: [239, 68, 68, 220], label: 'Interstate' },
  civil: { hex: '#F59E0B', rgba: [245, 158, 11, 220], label: 'Civil War' },
  colonial: { hex: '#A855F7', rgba: [168, 85, 247, 220], label: 'Colonial / Conquest' },
  rebellion: { hex: '#EC4899', rgba: [236, 72, 153, 220], label: 'Rebellion / Uprising' },
  religious: { hex: '#38BDF8', rgba: [56, 189, 248, 220], label: 'Religious' },
  proxy: { hex: '#14B8A6', rgba: [20, 184, 166, 220], label: 'Proxy War' },
  independence: { hex: '#22C55E', rgba: [34, 197, 94, 220], label: 'Independence' },
  succession: { hex: '#EAB308', rgba: [234, 179, 8, 220], label: 'Succession / Dynastic' },
  other: { hex: '#94A3B8', rgba: [148, 163, 184, 210], label: 'Other' },
};

export function getTypeColor(types?: string[]): { hex: string; rgba: [number, number, number, number]; label: string } {
  const primary = types?.[0] || 'other';
  return CONFLICT_TYPE_COLORS[primary] || CONFLICT_TYPE_COLORS.other;
}

export const ERA_PRESETS = [
  { id: 'all', label: 'All History', start: -3000, end: 2026 },
  { id: 'bronze', label: 'Bronze Age', start: -3000, end: -1200 },
  { id: 'classical', label: 'Classical Antiquity', start: -1200, end: 500 },
  { id: 'medieval', label: 'Medieval', start: 500, end: 1500 },
  { id: 'early_modern', label: 'Early Modern', start: 1500, end: 1789 },
  { id: '19c', label: 'Long 19th C.', start: 1789, end: 1914 },
  { id: 'modern', label: 'Modern Era', start: 1914, end: 2026 },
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
