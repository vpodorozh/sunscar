import { describe, expect, it } from 'vitest';
import { PRESETS, detectDevice, type DeviceEnv } from '../../src/app/device';
import { GestureRecognizer, HOLD_MS, TAP_SLOP_PX, type GestureHandler } from '../../src/app/gestures';
import { parseParams } from '../../src/app/params';
import { QualityLadder, type QualityStep, type QualityTarget } from '../../src/app/quality';
import { CameraRig, fitFraming, projectPlayHull, type Insets } from '../../src/render/camera';
import { getMap, playBoxOf } from '../../src/sim/map';

const PLAY_HULL = getMap('scar').cameraHull;
const PLAY_BOX = playBoxOf(getMap('scar'));

// ---- gesture recognizer ----
function rec() {
  const log: string[] = [];
  const h: GestureHandler = {
    tap: (x, y) => log.push(`tap ${x},${y}`),
    pan: (px, py, x, y) => log.push(`pan ${px},${py}>${x},${y}`),
    holdStart: (x, y) => log.push(`holdStart ${x},${y}`),
    holdMove: (x, y) => log.push(`holdMove ${x},${y}`),
    holdEnd: () => log.push('holdEnd'),
    aimMove: (x, y) => log.push(`aim ${x},${y}`),
    aimEnd: (x, y, c) => log.push(`aimEnd ${x},${y} ${c}`),
    transform: (_pcx, _pcy, _cx, _cy, s, r) => log.push(`xf ${s.toFixed(3)} ${r.toFixed(3)}`),
  };
  return { g: new GestureRecognizer(h), log };
}
const ground = { holdAllowed: true, aim: false };

describe('gesture recognizer', () => {
  it('tap: small move, quick release', () => {
    const { g, log } = rec();
    g.down(1, 100, 100, 0, ground);
    g.move(1, 100 + TAP_SLOP_PX - 1, 100, 50);
    g.up(1, 100 + TAP_SLOP_PX - 1, 100, 120);
    expect(log).toEqual([`tap ${100 + TAP_SLOP_PX - 1},100`]);
  });

  it('pan: moved > slop before hold time; no tap, ground-anchored from the down point', () => {
    const { g, log } = rec();
    g.down(1, 100, 100, 0, ground);
    g.move(1, 115, 100, 60);
    g.move(1, 130, 110, 400);
    g.up(1, 130, 110, 500);
    expect(log).toEqual(['pan 100,100>115,100', 'pan 115,100>130,110']);
  });

  it('hold-fire: still for HOLD_MS, then dragging aims instead of panning', () => {
    const { g, log } = rec();
    g.down(1, 100, 100, 0, ground);
    g.tick(HOLD_MS - 1);
    expect(log).toEqual([]);
    g.tick(HOLD_MS);
    g.move(1, 200, 150, HOLD_MS + 50);
    g.up(1, 200, 150, HOLD_MS + 100);
    expect(log).toEqual(['holdStart 100,100', 'holdMove 200,150', 'holdEnd']);
  });

  it('no hold when not allowed (pad / armed): a long still press is still a tap', () => {
    const { g, log } = rec();
    g.down(1, 50, 50, 0, { holdAllowed: false, aim: false });
    g.tick(600);
    g.up(1, 50, 50, 600);
    expect(log).toEqual(['tap 50,50']);
  });

  it('a second finger cancels a pending tap and stops hold-fire; no tap after a pinch', () => {
    const a = rec();
    a.g.down(1, 100, 100, 0, ground);
    a.g.down(2, 200, 100, 30, ground);
    a.g.up(2, 200, 100, 60);
    a.g.up(1, 100, 100, 80);
    expect(a.log.some((l) => l.startsWith('tap'))).toBe(false);
    // the lone remaining finger after a pinch does nothing until all fingers are up
    const b = rec();
    b.g.down(1, 100, 100, 0, ground);
    b.g.tick(HOLD_MS + 1);
    b.g.down(2, 200, 100, 400, ground);
    b.g.up(2, 200, 100, 450);
    b.g.move(1, 300, 300, 460);
    b.g.tick(2000);
    b.g.up(1, 300, 300, 2000);
    expect(b.log).toEqual(['holdStart 100,100', 'holdEnd']);
    b.g.down(3, 10, 10, 3000, ground);
    b.g.up(3, 10, 10, 3050);
    expect(b.log.at(-1)).toBe('tap 10,10');
  });

  it('pinch scale and twist with a 6° dead zone', () => {
    const { g, log } = rec();
    g.down(1, 100, 100, 0, ground);
    g.down(2, 200, 100, 0, ground);
    g.move(2, 300, 100, 10); // distance 100 → 200
    expect(log.at(-1)).toBe('xf 2.000 0.000');
    // rotate second finger by 4° around finger 1: inside dead zone
    const r = 200;
    const p = (deg: number) => [100 + r * Math.cos((deg * Math.PI) / 180), 100 + r * Math.sin((deg * Math.PI) / 180)] as const;
    g.move(2, ...p(4), 20);
    expect(log.at(-1)).toBe('xf 1.000 0.000');
    g.move(2, ...p(8), 30); // crosses 6° → full accumulated 8° applied
    expect(Number(log.at(-1)!.split(' ')[2])).toBeCloseTo((8 * Math.PI) / 180, 3);
    g.move(2, ...p(10), 40);
    expect(Number(log.at(-1)!.split(' ')[2])).toBeCloseTo((2 * Math.PI) / 180, 3);
  });

  it('orbital aim: follows the finger, casts on release, never pans; second finger cancels', () => {
    const a = rec();
    a.g.down(1, 10, 10, 0, { holdAllowed: false, aim: true });
    a.g.move(1, 80, 90, 50);
    a.g.up(1, 80, 90, 100);
    expect(a.log).toEqual(['aim 10,10', 'aim 80,90', 'aimEnd 80,90 true']);
    const b = rec();
    b.g.down(1, 10, 10, 0, { holdAllowed: false, aim: true });
    b.g.down(2, 90, 10, 10, ground);
    expect(b.log.at(-1)).toBe('aimEnd 10,10 false');
  });

  it('cancel drops everything', () => {
    const { g, log } = rec();
    g.down(1, 1, 1, 0, ground);
    g.tick(HOLD_MS);
    g.cancel();
    expect(log).toEqual(['holdStart 1,1', 'holdEnd']);
    expect(g.active).toBe(0);
  });
});

// ---- device tiers ----
describe('device tier detection', () => {
  const base: DeviceEnv = { coarse: false, maxTouchPoints: 0, deviceMemory: 8, hardwareConcurrency: 8 };
  const none = { quality: null, touch: false };
  it.each([
    ['desktop', base, 'desktop', false],
    ['iPhone (no deviceMemory, 6 cores, Apple GPU)', { coarse: true, maxTouchPoints: 5, hardwareConcurrency: 6, gpu: 'Apple GPU' }, 'mobile-high', true],
    ['iPadOS desktop UA', { ...base, maxTouchPoints: 5 }, 'mobile-high', true],
    ['low memory phone', { ...base, coarse: true, maxTouchPoints: 5, deviceMemory: 4 }, 'mobile-low', true],
    ['4 cores', { ...base, coarse: true, maxTouchPoints: 5, hardwareConcurrency: 4 }, 'mobile-low', true],
    ['Adreno 610', { ...base, coarse: true, maxTouchPoints: 5, gpu: 'Adreno (TM) 610' }, 'mobile-low', true],
    ['Adreno 730', { ...base, coarse: true, maxTouchPoints: 5, gpu: 'Adreno (TM) 730' }, 'mobile-high', true],
    ['Mali-G57', { ...base, coarse: true, maxTouchPoints: 5, gpu: 'Mali-G57 MC2' }, 'mobile-low', true],
    ['Mali-G710', { ...base, coarse: true, maxTouchPoints: 5, gpu: 'Mali-G710' }, 'mobile-high', true],
    ['weak desktop stays desktop', { ...base, hardwareConcurrency: 2, deviceMemory: 2 }, 'desktop', false],
  ] as [string, DeviceEnv, string, boolean][])('%s', (_n, env, tier, touch) => {
    expect(detectDevice(env, none)).toEqual({ tier, touch });
  });
  it('overrides', () => {
    expect(detectDevice(base, { quality: 'mobile-low', touch: false }).tier).toBe('mobile-low');
    expect(detectDevice(base, { quality: null, touch: true })).toEqual({ touch: true, tier: 'mobile-high' });
    expect(parseParams('?q=low&touch=1')).toMatchObject({ quality: 'mobile-low', touch: true });
    expect(parseParams('?q=high').quality).toBe('mobile-high');
    expect(parseParams('?q=desktop').quality).toBe('desktop');
    expect(parseParams('?q=ultra').quality).toBeNull();
    expect(parseParams('').touch).toBe(false);
  });
  it('preset DPR caps', () => {
    expect(PRESETS['mobile-low'].maxDpr).toBe(1.5);
    for (const p of Object.values(PRESETS)) expect(p.maxDpr).toBeLessThanOrEqual(2);
  });
});

// ---- quality ladder ----
function ladderFor(start: { dpr: number; shadows: boolean; bloom: boolean }): QualityStep[] {
  let dpr = start.dpr, shadows = start.shadows, bloom = start.bloom;
  const t: QualityTarget = {
    get pixelRatio() { return dpr; }, get shadows() { return shadows; }, get bloom() { return bloom; },
    setPixelRatio: (n) => { dpr = n; }, setShadows: (on) => { shadows = on; }, setBloom: (on) => { bloom = on; },
    setParticleScale: () => {},
  };
  const q = new QualityLadder(t, 18);
  while (q.stepDown()) { /* exhaust */ }
  expect(dpr).toBeGreaterThanOrEqual(1);
  return q.log;
}
describe('quality ladder', () => {
  it('desktop / mobile-high at DPR 2: full order', () => {
    expect(ladderFor({ dpr: 2, shadows: true, bloom: true })).toEqual(['dpr1.5', 'dpr1.25', 'dpr1', 'shadows', 'bloom', 'particles']);
  });
  it('mobile-low preset skips what it already applied', () => {
    expect(ladderFor({ dpr: 1.5, shadows: false, bloom: false })).toEqual(['dpr1.25', 'dpr1', 'particles']);
  });
  it('DPR 1 display skips DPR steps', () => {
    expect(ladderFor({ dpr: 1, shadows: true, bloom: true })).toEqual(['shadows', 'bloom', 'particles']);
  });
  it('samples: grace, threshold, one step per window', () => {
    let dpr = 2;
    const t: QualityTarget = {
      get pixelRatio() { return dpr; }, shadows: true, bloom: true,
      setPixelRatio: (n) => { dpr = n; }, setShadows: () => {}, setBloom: () => {}, setParticleScale: () => {},
    };
    const q = new QualityLadder(t, 20);
    for (let i = 0; i < 180; i++) q.sample(1 / 60 * 1.5); // 25 ms frames during the 3 s grace (4.5 s)
    expect(q.log.length).toBeLessThanOrEqual(1);
    const fast = new QualityLadder(t, 20);
    for (let i = 0; i < 600; i++) fast.sample(0.016);
    expect(fast.log).toEqual([]);
  });
});

// ---- camera framing ----
describe('camera framing', () => {
  const zero: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  const cases: [number, number, Insets][] = [
    [390, 844, zero], [844, 390, zero], [412, 915, zero], [1280, 720, zero],
    [390, 844, { top: 100, right: 0, bottom: 180, left: 0 }],
    [844, 390, { top: 48, right: 90, bottom: 60, left: 44 }],
  ];
  it.each(cases)('%i×%i keeps the play area inside the unobstructed rect', (w, h, ins) => {
    const f = fitFraming(w, h, ins, w < h);
    const pts = projectPlayHull(f, w, h);
    expect(pts.length).toBe(PLAY_HULL.length);
    for (const p of pts) {
      expect(p.x).toBeGreaterThanOrEqual(ins.left - 0.5);
      expect(p.x).toBeLessThanOrEqual(w - ins.right + 0.5);
      expect(p.y).toBeGreaterThanOrEqual(ins.top - 0.5);
      expect(p.y).toBeLessThanOrEqual(h - ins.bottom + 0.5);
    }
    // the four far-end / pad-field box corners are in the hull
    expect(PLAY_HULL).toContainEqual([PLAY_BOX.minX, PLAY_BOX.minZ]);
    expect(PLAY_HULL).toContainEqual([PLAY_BOX.minX, PLAY_BOX.maxZ]);
  });

  it('portrait puts the fortress at the bottom; landscape keeps yaw 0', () => {
    const f = fitFraming(390, 844, zero, true);
    const [fort] = projectPlayHull({ ...f }, 390, 844).slice(-1);
    const [spawn] = projectPlayHull({ ...f }, 390, 844);
    expect(fort!.y).toBeGreaterThan(spawn!.y);
    expect(fitFraming(1280, 720, zero, false).yaw).toBe(0);
  });

  it('refits only while the camera is unmoved; orientation flip always refits; reset returns to fit', () => {
    const rig = new CameraRig();
    rig.frame(1280, 720);
    const d0 = rig.targetDistance;
    expect(rig.maxDistance).toBeGreaterThanOrEqual(d0 * 1.15 - 1e-9);
    rig.zoom(-20);
    expect(rig.moved).toBe(true);
    expect(rig.frame(1200, 720)).toBe(false);
    expect(rig.targetDistance).toBeCloseTo(d0 - 20);
    expect(rig.frame(390, 844)).toBe(true);
    expect(rig.yaw).toBeCloseTo(Math.PI / 2);
    rig.rotate(0.3);
    rig.reset();
    expect(rig.yaw).toBeCloseTo(Math.PI / 2);
    expect(rig.moved).toBe(false);
    expect(rig.targetDistance).toBeCloseTo(rig.framing.distance);
  });
});
