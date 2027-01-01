// ST-B spatial navigation (STEAM.md §3.3) on rectangle fixtures: rows, grids, columns of different widths, no wrap.
import { describe, expect, it } from 'vitest';
import { navScore, pickInDirection, type Rect } from '../../src/ui/focus/engine';

const R = (left: number, top: number, w = 100, h = 40): Rect => ({ left, top, right: left + w, bottom: top + h });

describe('navScore', () => {
  it('rejects candidates behind or level with the focused box', () => {
    expect(navScore(R(0, 0), R(-120, 0), 'right')).toBeNull();
    expect(navScore(R(0, 0), R(0, 0), 'down')).toBeNull();
    expect(navScore(R(0, 0), R(0, 60), 'up')).toBeNull();
  });
  it('prefers aligned over nearer-but-offset', () => {
    const from = R(0, 0);
    expect(navScore(from, R(0, 100), 'down')!).toBeLessThan(navScore(from, R(300, 50), 'down')!);
  });
});

describe('pickInDirection', () => {
  // a 3 × 2 grid
  const g = [R(0, 0), R(120, 0), R(240, 0), R(0, 60), R(120, 60), R(240, 60)];
  it('moves through a grid', () => {
    expect(pickInDirection(g[0]!, 'right', g)).toBe(1);
    expect(pickInDirection(g[1]!, 'down', g)).toBe(4);
    expect(pickInDirection(g[5]!, 'left', g)).toBe(4);
    expect(pickInDirection(g[3]!, 'up', g)).toBe(0);
  });
  it('does not wrap', () => {
    expect(pickInDirection(g[2]!, 'right', g)).toBe(-1);
    expect(pickInDirection(g[0]!, 'up', g)).toBe(-1);
  });
  it('a wide button under a row is reached from every column, and up returns to the nearest column', () => {
    const row = [R(0, 0), R(120, 0), R(240, 0)];
    const wide = R(0, 80, 340);
    const all = [...row, wide];
    for (const r of row) expect(pickInDirection(r, 'down', all)).toBe(3);
    expect(pickInDirection(wide, 'up', all)).toBe(1); // centre column is straight above the wide button's centre
  });
  it('a centred column (start screen) goes straight down past off-axis side controls', () => {
    const start = R(300, 200, 200, 50);
    const daily = R(300, 280, 200, 40);
    const side = R(0, 260, 120, 30);
    expect(pickInDirection(start, 'down', [start, daily, side])).toBe(1);
  });
});
