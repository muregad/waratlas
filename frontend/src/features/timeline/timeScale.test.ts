import { describe, expect, it } from 'vitest';
import { fracToYear, makeEdges, makeTicks, yearToFrac, type TimeScale } from './timeScale';

const weighted: TimeScale = { domain: [-3000, 2026], weighted: true };
const linear: TimeScale = { domain: [-3000, 2026], weighted: false };

describe('timeScale', () => {
  it('maps anchors exactly under era weighting', () => {
    expect(yearToFrac(-3000, weighted)).toBe(0);
    expect(yearToFrac(500, weighted)).toBeCloseTo(0.28);
    expect(yearToFrac(1914, weighted)).toBeCloseTo(0.82);
    expect(yearToFrac(2026, weighted)).toBe(1);
  });

  it('round-trips year -> frac -> year within 1 year', () => {
    for (const s of [weighted, linear, { domain: [1800, 1950], weighted: true } as TimeScale]) {
      for (let y = s.domain[0]; y <= s.domain[1]; y += 37) {
        expect(Math.abs(fracToYear(yearToFrac(y, s), s) - y)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('falls back to linear when domain is zoomed', () => {
    const zoomed: TimeScale = { domain: [1800, 1900], weighted: true };
    expect(yearToFrac(1850, zoomed)).toBeCloseTo(0.5);
  });

  it('produces strictly ascending edges that cover the domain', () => {
    const edges = makeEdges(weighted, 120);
    expect(edges[0]).toBe(-3000);
    expect(edges[edges.length - 1]).toBe(2027);
    for (let i = 1; i < edges.length; i++) expect(edges[i]).toBeGreaterThan(edges[i - 1]);
    expect(edges.length).toBeGreaterThan(100);
  });

  it('produces linear ticks inside the domain', () => {
    const t = makeTicks({ domain: [1800, 1950], weighted: false }, 6);
    expect(t.every((y) => y >= 1800 && y <= 1950)).toBe(true);
    expect(t.length).toBeGreaterThanOrEqual(3);
  });
});
