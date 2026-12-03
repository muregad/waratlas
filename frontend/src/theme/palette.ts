/**
 * Cartographic data palettes for WarAtlas.
 * Every categorical colour has a Parchment (light) and Night Ink (dark) variant
 * tuned for >= 3:1 contrast against the respective canvas.
 */
export type ThemeName = 'light' | 'dark';
export type RGBA = [number, number, number, number];

interface TypeColorDef {
  label: string;
  light: string;
  dark: string;
}

export const CONFLICT_TYPES: Record<string, TypeColorDef> = {
  interstate: { label: 'Interstate', light: '#a8322d', dark: '#e0675e' },
  civil: { label: 'Civil War', light: '#b7701c', dark: '#e5a250' },
  colonial: { label: 'Colonial / Conquest', light: '#6e4a8e', dark: '#b393d6' },
  rebellion: { label: 'Rebellion / Uprising', light: '#a43f6c', dark: '#e07aa6' },
  religious: { label: 'Religious', light: '#2e6a8e', dark: '#74b3dc' },
  proxy: { label: 'Proxy War', light: '#2b7a72', dark: '#62c2b5' },
  independence: { label: 'Independence', light: '#4c7a36', dark: '#95c97a' },
  succession: { label: 'Succession / Dynastic', light: '#8a7419', dark: '#d9c160' },
  other: { label: 'Other', light: '#7a7266', dark: '#9c968a' },
};

export function hexToRgba(hex: string, alpha = 255): RGBA {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alpha];
}

export function typeColor(type: string | undefined, theme: ThemeName): string {
  const def = CONFLICT_TYPES[type || 'other'] || CONFLICT_TYPES.other;
  return def[theme];
}

export function primaryTypeColor(types: string[] | undefined, theme: ThemeName): string {
  return typeColor(types?.[0], theme);
}

export interface EraDef {
  id: string;
  label: string;
  short: string;
  start: number;
  end: number;
  light: string;
  dark: string;
}

export const ERAS: EraDef[] = [
  { id: 'bronze', label: 'Bronze Age', short: 'Bronze', start: -3000, end: -1200, light: '#c9a46a', dark: '#6b5530' },
  { id: 'classical', label: 'Classical Antiquity', short: 'Classical', start: -1200, end: 500, light: '#b9a37c', dark: '#5b5040' },
  { id: 'medieval', label: 'Medieval', short: 'Medieval', start: 500, end: 1500, light: '#a7a184', dark: '#4b4c3e' },
  { id: 'early_modern', label: 'Early Modern', short: 'Early Mod.', start: 1500, end: 1789, light: '#9aa39a', dark: '#3e4a48' },
  { id: '19c', label: 'Long 19th Century', short: '19th C.', start: 1789, end: 1914, light: '#93a0ab', dark: '#3a4552' },
  { id: 'modern', label: 'Modern Era', short: 'Modern', start: 1914, end: 2026, light: '#a0939f', dark: '#4a3f4f' },
];

export const FULL_DOMAIN: [number, number] = [-3000, 2026];
