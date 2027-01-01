import { describe, expect, it } from 'vitest';
import { resolvePixelRatio, resolveUiScale } from '../../src/app/features/uiscale';

describe('ui scale', () => {
  it('auto is 150 on Deck, else 100; explicit values win', () => {
    expect(resolveUiScale('auto', true)).toBe(1.5);
    expect(resolveUiScale('auto', false)).toBe(1);
    expect(resolveUiScale(125, true)).toBe(1.25);
    expect(resolveUiScale(100, true)).toBe(1);
  });
  it('render scale multiplies the DPR cap, which is 1 on Deck', () => {
    expect(resolvePixelRatio(2, 2, 1, false)).toBe(2);
    expect(resolvePixelRatio(3, 1.5, 0.5, false)).toBe(0.75);
    expect(resolvePixelRatio(2, 2, 1, true)).toBe(1);
    expect(resolvePixelRatio(1, 2, 0.7, true)).toBeCloseTo(0.7);
  });
});
