import { describe, expect, it } from 'vitest';
import { HITSTOP, HitStop } from '../../src/fx/hitstop';
import { SHAKE, Trauma, attenuate, valueNoise, type ShakeOffsets } from '../../src/fx/shake';

describe('trauma', () => {
  it('add clamps to 1, ignores non-positive; decays linearly to 0; shake = trauma^2', () => {
    const t = new Trauma();
    t.add(-1);
    expect(t.trauma).toBe(0);
    t.add(0.8);
    t.add(0.8);
    expect(t.trauma).toBe(1);
    t.update(0.25);
    expect(t.trauma).toBeCloseTo(1 - 1.2 * 0.25);
    expect(t.shake).toBeCloseTo(t.trauma ** 2);
    t.update(10);
    expect(t.trauma).toBe(0);
  });

  it('attenuates by distance from the camera focus', () => {
    expect(attenuate(1, 0)).toBe(1);
    expect(attenuate(1, 70)).toBeCloseTo(0.5);
    expect(attenuate(1, 1000)).toBeCloseTo(0.35);
    const t = new Trauma();
    t.add(0.4, 70);
    expect(t.trauma).toBeCloseTo(0.2);
  });

  it('offsets are bounded by the maxima and zero without trauma or fx', () => {
    const t = new Trauma();
    const zero: ShakeOffsets = { yaw: 0, pitch: 0, roll: 0, x: 0, y: 0, z: 0 };
    expect(t.sample(1.234)).toEqual(zero);
    t.add(1);
    let moved = false;
    for (let i = 0; i < 2000; i++) {
      const o = t.sample(i * 0.013);
      expect(Math.abs(o.yaw)).toBeLessThanOrEqual(SHAKE.maxYaw);
      expect(Math.abs(o.pitch)).toBeLessThanOrEqual(SHAKE.maxPitch);
      expect(Math.abs(o.roll)).toBeLessThanOrEqual(SHAKE.maxRoll);
      for (const v of [o.x, o.y, o.z]) expect(Math.abs(v)).toBeLessThanOrEqual(SHAKE.maxTrans);
      moved ||= o.x !== 0;
    }
    expect(moved).toBe(true);
    t.scale = 0;
    expect(t.sample(1.234)).toEqual(zero);
  });

  it('noise is smooth, deterministic and in range', () => {
    let prev = valueNoise(11, 0);
    for (let i = 1; i < 1000; i++) {
      const v = valueNoise(11, i * 0.01);
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
      expect(Math.abs(v - prev)).toBeLessThan(0.05);
      expect(valueNoise(11, i * 0.01)).toBe(v);
      prev = v;
    }
  });
});

describe('hit-stop', () => {
  it('freezes for the duration', () => {
    const h = new HitStop();
    expect(h.request({ duration: 0.06 })).toBeCloseTo(0.06);
    h.update(0.059);
    expect(h.frozen).toBe(true);
    h.update(0.002);
    expect(h.frozen).toBe(false);
    expect(h.remaining).toBe(0);
  });

  it('a longer request replaces the current one; shorter or equal is ignored', () => {
    const h = new HitStop();
    h.request({ duration: 0.06 });
    expect(h.request({ duration: 0.03 })).toBe(0);
    expect(h.request({ duration: 0.06 })).toBe(0);
    expect(h.remaining).toBeCloseTo(0.06);
    expect(h.request({ duration: 0.1 })).toBeCloseTo(0.1);
    expect(h.remaining).toBeCloseTo(0.1);
  });

  it('enforces the minimum gap except for boss requests', () => {
    const h = new HitStop();
    h.request({ duration: 0.03 });
    h.update(0.03 + HITSTOP.minGap - 0.01);
    expect(h.request({ duration: 0.03 })).toBe(0);
    expect(h.request({ duration: 0.03, boss: true })).toBeCloseTo(0.03);
    h.update(0.03 + HITSTOP.minGap + 0.01);
    expect(h.request({ duration: 0.03 })).toBeCloseTo(0.03);
  });

  it('total freeze stays within 160 ms in any 2 s window', () => {
    const h = new HitStop();
    let frozen: number[] = [];
    const dt = 0.001;
    for (let i = 0; i < 10_000; i++) {
      if (i % 7 === 0) h.request({ duration: 0.035 + (i % 5) * 0.02, boss: i % 3 === 0 });
      frozen.push(h.frozen ? 1 : 0);
      h.update(dt);
    }
    let sum = 0;
    let max = 0;
    frozen.forEach((f, i) => {
      sum += f;
      if (i >= 2000) sum -= frozen[i - 2000]!;
      max = Math.max(max, sum);
    });
    expect(max * dt).toBeLessThanOrEqual(HITSTOP.budget + 2 * dt);
    expect(frozen.reduce((a, b) => a + b, 0)).toBeGreaterThan(300);
  });

  // Spec ambiguity (DESIGN 10.2): Leviathan death is listed as 180 ms but the 2 s budget is 160 ms.
  // The implementation applies the budget; this pins that behaviour.
  it('a 180 ms request is clamped to the budget', () => {
    expect(new HitStop().request({ duration: 0.18, boss: true })).toBeCloseTo(HITSTOP.budget);
  });

  it('is disabled above 2x speed and with fx off', () => {
    const h = new HitStop();
    expect(h.request({ duration: 0.05, speed: 2.5 })).toBe(0);
    expect(h.request({ duration: 0.05, speed: 2 })).toBeGreaterThan(0);
    const off = new HitStop();
    off.enabled = false;
    expect(off.request({ duration: 0.05 })).toBe(0);
    off.slowmo(0.25, 1.2);
    expect(off.timeScale).toBe(1);
  });

  it('slow-mo eases from the scale back to 1; reset clears everything', () => {
    const h = new HitStop();
    h.slowmo(0.25, 1.2);
    expect(h.timeScale).toBeCloseTo(0.25);
    let prev = h.timeScale;
    for (let i = 0; i < 11; i++) {
      h.update(0.1);
      expect(h.timeScale).toBeGreaterThanOrEqual(prev);
      prev = h.timeScale;
    }
    h.update(0.2);
    expect(h.timeScale).toBe(1);
    h.slowmo(0.25, 1);
    h.request({ duration: 0.1 });
    h.reset();
    expect(h.timeScale).toBe(1);
    expect(h.frozen).toBe(false);
    expect(h.request({ duration: 0.1 })).toBeCloseTo(0.1);
  });
});
