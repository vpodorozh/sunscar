// Release review #1 S2: brightness budget and storm readability knobs (render/post/readability.ts, fx/juice.ts).
import { describe, expect, it } from 'vitest';
import { LOAD_FROM, LOAD_SPAN, fxLoad } from '../../src/fx/juice';
import { LOOKS } from '../../src/render/looks';
import {
  DEFAULT_POST, GROUP_FLASH_FLOOR, HIT_FLASH_FLOOR, HIT_FLASH_PEAK, adaptPost, groupFlashK, hitFlashAmp, postOf,
} from '../../src/render/post/readability';

describe('effects load', () => {
  it('is 0 up to LOAD_FROM, ramps over LOAD_SPAN, clamps at 1', () => {
    expect(fxLoad(0)).toBe(0);
    expect(fxLoad(LOAD_FROM)).toBe(0);
    expect(fxLoad(LOAD_FROM + LOAD_SPAN / 2)).toBeCloseTo(0.5);
    expect(fxLoad(LOAD_FROM + LOAD_SPAN * 3)).toBe(1);
  });
});

describe('adaptive post', () => {
  it('at rest returns the map settings unchanged', () => {
    const a = adaptPost(DEFAULT_POST, 0);
    expect(a.strength).toBe(DEFAULT_POST.bloomStrength);
    expect(a.threshold).toBe(DEFAULT_POST.bloomThreshold);
    expect(a.cap).toBe(DEFAULT_POST.bloomCap);
    expect(a.exposure).toBe(DEFAULT_POST.exposure);
    expect(a.headroom).toBe(DEFAULT_POST.headroom);
  });

  it('under full load: weaker, capped bloom, a little less exposure, a tighter shoulder', () => {
    const a = adaptPost(DEFAULT_POST, 1);
    const b = adaptPost(DEFAULT_POST, 5); // clamped
    expect(b).toEqual(a);
    expect(a.strength).toBeLessThan(DEFAULT_POST.bloomStrength * 0.6);
    expect(a.cap).toBeLessThan(DEFAULT_POST.bloomCap);
    expect(a.threshold).toBeGreaterThan(DEFAULT_POST.bloomThreshold);
    expect(a.exposure).toBeLessThan(1);
    expect(a.exposure).toBeGreaterThan(0.9); // eased, never a visible dimming
    expect(a.headroom).toBeLessThan(DEFAULT_POST.headroom);
  });

  it('per-map looks override only what they set; the S2 maps set their own bloom', () => {
    expect(postOf(undefined)).toEqual(DEFAULT_POST);
    expect(postOf({ bloomStrength: 0.5 })).toEqual({ ...DEFAULT_POST, bloomStrength: 0.5 });
    expect(postOf(LOOKS.bloom.post).bloomStrength).toBeLessThan(DEFAULT_POST.bloomStrength);
    expect(postOf(LOOKS.glass.post).bloomThreshold).toBeGreaterThan(DEFAULT_POST.bloomThreshold);
    expect(postOf(LOOKS.wadi.post).stormFog).toBeLessThan(DEFAULT_POST.stormFog);
    expect(postOf(LOOKS.wadi.post).stormSun).toBeGreaterThan(0);
    for (const look of Object.values(LOOKS)) {
      const p = postOf(look.post);
      expect(p.stormFog).toBeGreaterThan(0);
      expect(p.stormFog).toBeLessThanOrEqual(1);
      expect(p.bloomCap).toBeGreaterThan(p.bloomThreshold);
    }
  });
});

describe('enemy hit flash budget', () => {
  it('first hits flash at the peak; sustained fire settles at the floor', () => {
    expect(hitFlashAmp(0)).toBe(HIT_FLASH_PEAK);
    expect(hitFlashAmp(1)).toBe(HIT_FLASH_PEAK);
    expect(hitFlashAmp(4)).toBeLessThan(HIT_FLASH_PEAK);
    expect(hitFlashAmp(100)).toBeCloseTo(HIT_FLASH_PEAK * HIT_FLASH_FLOOR);
  });

  it('a large group flashing together shares one budget', () => {
    expect(groupFlashK(0)).toBe(1);
    expect(groupFlashK(5)).toBe(1);
    expect(groupFlashK(20)).toBeCloseTo(0.5);
    expect(groupFlashK(1000)).toBe(GROUP_FLASH_FLOOR);
  });
});
