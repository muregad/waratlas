import { useMemo } from 'react';
import { useWorkbenchStore } from '../store/useWorkbenchStore';
import { hexToRgba, type RGBA, type ThemeName } from './palette';

export interface ThemeTokens {
  theme: ThemeName;
  canvas: string;
  surface: string;
  surface2: string;
  line: string;
  lineStrong: string;
  ink: string;
  inkMuted: string;
  inkFaint: string;
  accent: string;
  brass: string;
  casualty: string;
  certainty: string;
  spatial: string;
  rgba: (hex: string, alpha?: number) => RGBA;
}

const TOKEN_VARS: Record<Exclude<keyof ThemeTokens, 'theme' | 'rgba'>, string> = {
  canvas: '--wa-canvas',
  surface: '--wa-surface',
  surface2: '--wa-surface-2',
  line: '--wa-line',
  lineStrong: '--wa-line-strong',
  ink: '--wa-ink',
  inkMuted: '--wa-ink-muted',
  inkFaint: '--wa-ink-faint',
  accent: '--wa-accent',
  brass: '--wa-brass',
  casualty: '--wa-casualty',
  certainty: '--wa-certainty',
  spatial: '--wa-spatial',
};

export function readThemeTokens(theme: ThemeName): ThemeTokens {
  const cs = getComputedStyle(document.documentElement);
  const out = { theme, rgba: hexToRgba } as ThemeTokens;
  for (const [k, v] of Object.entries(TOKEN_VARS)) {
    (out as unknown as Record<string, string>)[k] = cs.getPropertyValue(v).trim() || '#888888';
  }
  return out;
}

/** Resolved design tokens for imperative renderers (ECharts, deck.gl, MapLibre, Cytoscape). */
export function useThemeTokens(): ThemeTokens {
  const theme = useWorkbenchStore((s) => s.uiTheme);
  // data-theme is set synchronously in setUiTheme, so computed styles are current here.
  return useMemo(() => readThemeTokens(theme), [theme]);
}
