import { describe, expect, it } from 'vitest';
import { mulberry32, rand, randInt, randRange } from '../../src/sim/rng';

describe('rng', () => {
  it('same seed gives the same sequence', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 100; i++) expect(a()).toBe(b());
  });
  it('different seeds differ', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    const sa = Array.from({ length: 10 }, a);
    const sb = Array.from({ length: 10 }, b);
    expect(sa).not.toEqual(sb);
  });
  it('outputs in [0,1) and helpers respect bounds', () => {
    const h = { rngState: 7 };
    for (let i = 0; i < 5000; i++) {
      const v = rand(h);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const r = randRange(h, -2, 3);
      expect(r).toBeGreaterThanOrEqual(-2);
      expect(r).toBeLessThan(3);
      const n = randInt(h, 1, 6);
      expect(Number.isInteger(n) && n >= 1 && n <= 6).toBe(true);
    }
  });
});
