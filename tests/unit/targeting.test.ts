import { describe, expect, it } from 'vitest';
import { STORM_RANGE_MULT } from '../../src/sim/constants';
import { TURRETS } from '../../src/sim/data/turrets';
import { findTarget, findTargets, inRange } from '../../src/sim/targeting';
import { effectiveRange, turretStats } from '../../src/sim/turrets';
import type { Enemy, GameState, TargetMode, Turret } from '../../src/sim/types';
import { arena, dummy, originTurret } from './helpers';

const pick = (s: GameState, t: Turret, mode: TargetMode = t.mode): Enemy | null =>
  findTarget(s, t, turretStats(t), effectiveRange(s, t), mode);

describe('target modes', () => {
  const build = () => {
    const s = arena();
    const t = originTurret(s, 'pulse');
    const a = dummy(s, 8, 0, 'raider', { dist: 100, hp: 30, shield: 0 }); // furthest along
    const b = dummy(s, 3, 0, 'raider', { dist: 50, hp: 90, shield: 0 }); // closest
    const c = dummy(s, 6, 0, 'raider', { dist: 10, hp: 50, shield: 60 }); // last, highest hp+shield
    const d = dummy(s, 7, 0, 'raider', { dist: 40, hp: 5, shield: 0 }); // weakest
    return { s, t, a, b, c, d };
  };

  it('each mode picks the expected enemy', () => {
    const { s, t, a, b, c, d } = build();
    expect(pick(s, t, 'first')).toBe(a);
    expect(pick(s, t, 'last')).toBe(c);
    expect(pick(s, t, 'strongest')).toBe(c);
    expect(pick(s, t, 'weakest')).toBe(d);
    expect(pick(s, t, 'closest')).toBe(b);
  });

  it('"first" compares distance remaining, not distance travelled, across lanes', () => {
    const s = arena();
    const t = originTurret(s, 'pulse');
    dummy(s, 5, 0, 'raider', { lane: 'A', dist: 100 }); // 94 left
    const b = dummy(s, 5, 1, 'raider', { lane: 'B', dist: 95 }); // 93 left
    expect(pick(s, t, 'first')).toBe(b);
  });

  it('ties resolve to the lowest id, regardless of array order', () => {
    const s = arena();
    const t = originTurret(s, 'pulse');
    const first = dummy(s, 4, 0, 'raider', { dist: 20 });
    dummy(s, 4, 0, 'raider', { dist: 20 });
    s.enemies.reverse();
    for (const m of ['first', 'last', 'strongest', 'weakest', 'closest'] as const) expect(pick(s, t, m)).toBe(first);
  });

  it('default modes come from the turret table', () => {
    expect(TURRETS.lance.defaultMode).toBe('strongest');
    expect(TURRETS.pulse.defaultMode).toBe('first');
  });
});

describe('filters', () => {
  it('ignores out-of-range enemies, dead and burrowed', () => {
    const s = arena();
    const t = originTurret(s, 'pulse');
    const r = effectiveRange(s, t);
    dummy(s, r + 0.01, 0);
    dummy(s, 2, 0, 'raider', { hp: 0 });
    dummy(s, 2, 0, 'leviathan', { burrowed: true });
    expect(pick(s, t)).toBeNull();
    const edge = dummy(s, 0, r);
    expect(pick(s, t)).toBe(edge);
  });

  it('range uses XZ distance including lateral offset', () => {
    expect(inRange({ x: 0, z: 0 }, { x: 8, z: 8 } as Enemy, 11)).toBe(false);
    expect(inRange({ x: 0, z: 0 }, { x: 8, z: 8 } as Enemy, 11.4)).toBe(true);
    expect(inRange({ x: 0, z: 0 }, { x: 3, z: 0 } as Enemy, 10, 4)).toBe(false);
  });

  it('mortar ignores flyers and targets inside min range', () => {
    const s = arena();
    const t = originTurret(s, 'mortar');
    const min = turretStats(t).minRange!;
    dummy(s, min + 2, 0, 'flitwing');
    dummy(s, min - 0.5, 0, 'raider', { dist: 150 });
    expect(pick(s, t)).toBeNull();
    const ok = dummy(s, min + 1, 0, 'raider', { dist: 1 });
    expect(pick(s, t)).toBe(ok);
  });

  it('flak prefers a flyer over a further-along ground enemy and falls back to ground', () => {
    const s = arena();
    const t = originTurret(s, 'flak');
    const ground = dummy(s, 2, 0, 'raider', { dist: 190 });
    expect(pick(s, t)).toBe(ground);
    const air = dummy(s, 10, 0, 'flitwing', { dist: 1 });
    expect(pick(s, t)).toBe(air);
    expect(pick(s, t, 'closest')).toBe(air);
    expect(findTargets(s, t, turretStats(t), effectiveRange(s, t), 2)).toEqual([air, ground]);
  });

  it('storm multiplies effective range', () => {
    const s = arena();
    const t = originTurret(s, 'pulse');
    const base = turretStats(t).range;
    const e = dummy(s, base - 0.1, 0);
    expect(pick(s, t)).toBe(e);
    s.storm = true;
    expect(effectiveRange(s, t)).toBeCloseTo(base * STORM_RANGE_MULT);
    expect(pick(s, t)).toBeNull();
  });
});
