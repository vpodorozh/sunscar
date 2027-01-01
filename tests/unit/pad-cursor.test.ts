// ST-B pad cursor (STEAM.md §3.2): snap radius, d-pad cone jumps (also on every map's real pad layout), edge follow,
// sticky aim, aim assist.
import { describe, expect, it } from 'vitest';
import { assistPoint, CURSOR, jumpTarget, PadCursor, snapTarget, type ScreenTarget } from '../../src/app/pad/cursor';
import { PAD_DIRS } from '../../src/app/pad/state';
import { MAPS } from '../../src/sim/data/maps';

const T = (id: number, x: number, y: number, r = 20): ScreenTarget => ({ id, x, y, r });

describe('snapTarget', () => {
  it('snaps within 1.5× the radius to the nearest target', () => {
    const ts = [T(0, 100, 100), T(1, 160, 100)];
    expect(snapTarget({ x: 129, y: 100 }, ts)?.id).toBe(0);
    expect(snapTarget({ x: 131, y: 100 }, ts)?.id).toBe(1);
    expect(snapTarget({ x: 100, y: 100 + 20 * CURSOR.snapMul + 1 }, ts)).toBeNull();
  });
});

describe('jumpTarget', () => {
  const grid = [T(0, 0, 0), T(1, 100, 0), T(2, 0, 100), T(3, 100, 100), T(4, 300, 40)];
  it('moves inside the 90° cone and prefers straight ahead', () => {
    expect(jumpTarget({ x: 0, y: 0 }, 'right', grid, 0)?.id).toBe(1);
    expect(jumpTarget({ x: 0, y: 0 }, 'down', grid, 0)?.id).toBe(2);
    expect(jumpTarget({ x: 100, y: 100 }, 'up', grid, 3)?.id).toBe(1);
    expect(jumpTarget({ x: 0, y: 0 }, 'left', grid, 0)).toBeNull();
  });
  it('never returns a target outside ±45°', () => {
    expect(jumpTarget({ x: 0, y: 0 }, 'right', [T(9, 10, 50)], null)).toBeNull();
    expect(jumpTarget({ x: 0, y: 0 }, 'right', [T(9, 50, 49)], null)?.id).toBe(9);
  });
  it('on every map, a d-pad walk from any pad always lands on a pad and can reach every pad', () => {
    for (const id of Object.keys(MAPS) as (keyof typeof MAPS)[]) {
      const map = MAPS[id];
      if (!map) continue;
      // top-down screen projection: x right, z down
      const ts = map.pads.map((p, i) => T(i, p.x * 10, p.z * 10));
      const seen = new Set<number>([0]);
      const queue = [0];
      while (queue.length) {
        const cur = ts[queue.shift()!]!;
        for (const d of PAD_DIRS) {
          const n = jumpTarget(cur, d, ts, cur.id);
          if (!n) continue;
          expect(ts).toContain(n);
          if (!seen.has(n.id)) { seen.add(n.id); queue.push(n.id); }
        }
      }
      expect(seen.size, `map ${id}`).toBe(ts.length);
    }
  });
});

describe('PadCursor', () => {
  it('starts at the centre, moves with the stick and clamps to the viewport', () => {
    const c = new PadCursor();
    c.step(0, 0, 0, 1, 800, 600, null);
    expect([c.x, c.y]).toEqual([400, 300]);
    c.step(0.1, 1, 0, 1, 800, 600, null);
    expect(c.x).toBeCloseTo(400 + CURSOR.speed * 0.1, 6);
    for (let i = 0; i < 100; i++) c.step(0.1, 1, 1, 1, 800, 600, null);
    expect(c.x).toBe(800 - CURSOR.margin);
    expect(c.y).toBe(600 - CURSOR.margin);
  });
  it('asks the camera to follow only while pushing into the edge band', () => {
    const c = new PadCursor();
    c.place(790, 300);
    expect(c.step(0.016, 1, 0, 1, 800, 600, null).panX).toBeGreaterThan(0);
    expect(c.step(0.016, 0, 0, 1, 800, 600, null).panX).toBe(0);
    expect(c.step(0.016, -0.5, 0, 1, 800, 600, null).panX).toBe(0);
    c.place(400, 20);
    expect(c.step(0.016, 0, -1, 1, 800, 600, null).panY).toBeLessThan(0);
  });
  it('slows over a pad and pulls onto it while the stick rests', () => {
    const a = new PadCursor(); a.place(100, 100);
    const b = new PadCursor(); b.place(100, 100);
    a.step(0.1, 1, 0, 1, 800, 600, null);
    b.step(0.1, 1, 0, 1, 800, 600, { x: 500, y: 100 });
    expect(b.x - 100).toBeLessThan(a.x - 100);
    const c = new PadCursor(); c.place(110, 100);
    for (let i = 0; i < 30; i++) c.step(0.016, 0, 0, 1, 800, 600, { x: 100, y: 100 });
    expect(Math.abs(c.x - 100)).toBeLessThan(1);
  });
  it('speed setting scales movement', () => {
    const a = new PadCursor(); a.place(100, 100); a.step(0.1, 0.5, 0, 1, 2000, 600, null);
    const b = new PadCursor(); b.place(100, 100); b.step(0.1, 0.5, 0, 2, 2000, 600, null);
    expect(b.x - 100).toBeCloseTo(2 * (a.x - 100), 6);
  });
});

describe('assistPoint', () => {
  it('picks the nearest point within the radius', () => {
    expect(assistPoint({ x: 0, y: 0 }, [{ x: 30, y: 0 }, { x: 10, y: 10 }])).toEqual({ x: 10, y: 10 });
    expect(assistPoint({ x: 0, y: 0 }, [{ x: CURSOR.assistPx + 1, y: 0 }])).toBeNull();
  });
});
