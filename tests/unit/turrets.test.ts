import { describe, expect, it } from 'vitest';
import { FIXED_DT, RESONANCE_MULT } from '../../src/sim/constants';
import { OVERCHARGE } from '../../src/sim/data/abilities';
import { ARC_JUMP_RANGE, LANCE_BEAM_WIDTH, MORTAR_FLIGHT_TIME, TURRETS, TURRET_TYPES } from '../../src/sim/data/turrets';
import { ENEMIES } from '../../src/sim/data/enemies';
import { BOSS_SLOW_FACTOR, BOSS_STUN_CAP } from '../../src/sim/constants';
import { enemySpeed } from '../../src/sim/enemies';
import { processDeaths } from '../../src/sim/step';
import { drainEvents } from '../../src/sim/events';
import { predictPosition, turretStats, updateTurrets } from '../../src/sim/turrets';
import type { Branch, Enemy, GameState, TurretType } from '../../src/sim/types';
import { addTurret, arena, combat, dummy, ofType, originTurret, spawnEnemy, stepN } from './helpers';

const lost = (e: Enemy) => e.maxHp - e.hp;
const small = { hp: 1e6, maxHp: 1e6 };
// stasis is an aura; the Mine Layer (P3-B) never fires (its mines do the damage: tests/unit/turrets-p3.test.ts)
const attackers = TURRET_TYPES.filter((t) => t !== 'stasis' && t !== 'mine');

describe('fire cadence', () => {
  for (const type of attackers) {
    it(`${type} L1 fires rate x 10 +- 1 shots in 10 s`, () => {
      const s = arena();
      const t = originTurret(s, type);
      dummy(s, 8, 0);
      const shots = ofType(combat(s, 600), 'fire').length;
      expect(Math.abs(shots - turretStats(t).rate * 10)).toBeLessThanOrEqual(1);
    });

    it(`${type}: idle time builds no debt; first shot is immediate, no burst`, () => {
      const s = arena();
      const t = originTurret(s, type);
      expect(ofType(combat(s, 600), 'fire')).toHaveLength(0);
      expect(t.cooldown).toBe(0);
      dummy(s, 8, 0);
      expect(ofType(combat(s, 1), 'fire')).toHaveLength(1);
      const period = 60 / turretStats(t).rate;
      expect(ofType(combat(s, Math.floor(period) - 2), 'fire')).toHaveLength(0);
    });
  }

  it('every level and branch is selected from the table', () => {
    const s = arena();
    for (const type of TURRET_TYPES) {
      const def = TURRETS[type];
      const t = originTurret(s, type);
      for (const l of [1, 2, 3] as const) { t.level = l; expect(turretStats(t)).toBe(def.levels[l - 1]); }
      t.level = 4;
      for (const b of ['A', 'B'] as Branch[]) { t.branch = b; expect(turretStats(t)).toBe(def.branches[b]); }
    }
  });
});

describe('pulse', () => {
  it('is instant hitscan with the table damage and air hits', () => {
    const s = arena();
    const t = originTurret(s, 'pulse', 2);
    const e = dummy(s, 5, 0, 'flitwing', small);
    const ev = combat(s, 1);
    expect(lost(e)).toBeCloseTo(turretStats(t).damage);
    expect(ofType(ev, 'fire')[0]).toMatchObject({ turretId: t.id, targetIds: [e.id] });
    expect(s.projectiles).toHaveLength(0);
    expect(t.targetId).toBe(e.id);
    expect(t.aim).toBeCloseTo(Math.PI / 2);
  });

  it('Sabot applies its armor pierce', () => {
    const s = arena();
    const t = originTurret(s, 'pulse', 4, 'B');
    const e = dummy(s, 5, 0, 'walker', small);
    combat(s, 1);
    const st = turretStats(t);
    expect(lost(e)).toBeCloseTo(st.damage - ENEMIES.walker.armor * (1 - st.armorPierce!));
  });

  it('Gatling starts at half rate, reaches full after spin-up, resets after 1 s idle', () => {
    const s = arena();
    const t = originTurret(s, 'pulse', 4, 'A');
    const { rate, spinUp } = turretStats(t);
    const e = dummy(s, 5, 0);
    const first = ofType(combat(s, 30), 'fire').length; // 0.5 s, spinning up
    combat(s, Math.ceil(spinUp! * 60));
    const full = ofType(combat(s, 600), 'fire').length;
    expect(Math.abs(full - rate * 10)).toBeLessThanOrEqual(2);
    expect(first).toBeGreaterThanOrEqual(rate * 0.5 * 0.5 - 1);
    expect(first).toBeLessThan(rate * 0.5 * 0.85);
    // short gap keeps the spin
    e.hp = 0;
    combat(s, 30);
    expect(t.spin).toBeGreaterThanOrEqual(spinUp!);
    combat(s, 40);
    expect(t.spin).toBe(0);
    e.hp = e.maxHp;
    expect(ofType(combat(s, 30), 'fire').length).toBe(first);
  });
});

describe('arc', () => {
  const line = (s: GameState, n: number, gap: number) => Array.from({ length: n }, (_, i) => dummy(s, 5 + i * gap, 0, 'raider', { ...small, dist: 100 - i }));

  it('hits at most `chains` distinct enemies with falloff^n', () => {
    const s = arena();
    const t = originTurret(s, 'arc');
    const st = turretStats(t);
    const es = line(s, st.chains! + 3, 1);
    const fire = ofType(combat(s, 1), 'fire')[0]!;
    expect(new Set(fire.targetIds).size).toBe(st.chains);
    expect(fire.targetIds).toHaveLength(st.chains!);
    es.forEach((e, i) => expect(lost(e)).toBeCloseTo(i < st.chains! ? st.damage * st.chainFalloff! ** i : 0));
  });

  it('each jump is limited to the jump range from the previous link', () => {
    const s = arena();
    originTurret(s, 'arc', 3);
    const es = line(s, 3, ARC_JUMP_RANGE - 0.1); // 5, 10.9, 16.8: beyond turret range but reachable by chain
    const far = dummy(s, es[2]!.x + ARC_JUMP_RANGE + 0.1, 0, 'raider', small);
    const fire = ofType(combat(s, 1), 'fire')[0]!;
    expect(fire.targetIds).toEqual(es.map((e) => e.id));
    expect(lost(far)).toBe(0);
  });

  it('Storm branch has no falloff; shields take shieldMult damage', () => {
    const s = arena();
    const t = originTurret(s, 'arc', 4, 'A');
    const st = turretStats(t);
    const es = line(s, st.chains!, 1);
    es[1]!.shield = es[1]!.maxShield = 1000;
    combat(s, 1);
    expect(st.chains).toBeGreaterThan(turretStats({ ...t, level: 3 }).chains!);
    es.forEach((e, i) => { if (i !== 1) expect(lost(e)).toBeCloseTo(st.damage); });
    expect(1000 - es[1]!.shield).toBeCloseTo(st.damage * st.shieldMult!);
  });

  it('never chains to dead or burrowed enemies', () => {
    const s = arena();
    originTurret(s, 'arc');
    const a = dummy(s, 5, 0, 'raider', { ...small, dist: 100 });
    dummy(s, 5.5, 0, 'raider', { hp: 0 });
    dummy(s, 5.5, 0, 'leviathan', { burrowed: true });
    expect(ofType(combat(s, 1), 'fire')[0]!.targetIds).toEqual([a.id]);
  });
});

describe('Overload', () => {
  const setup = (neighbourHp: number, victimMax: number) => {
    const s = arena();
    const t = originTurret(s, 'arc', 4, 'B');
    const ov = turretStats(t).overload!;
    const victim = dummy(s, 5, 0, 'raider', { hp: 1, maxHp: victimMax, dist: 100 });
    // out of chain reach (jump range > radius, so keep the chain from touching it by making it a single-link shot)
    const n = dummy(s, 5 + ov.radius, 0, 'raider', { hp: neighbourHp, maxHp: neighbourHp, burrowed: true });
    updateTurrets(s, FIXED_DT);
    n.burrowed = false;
    return { s, t, ov, victim, n };
  };

  for (const victimMax of [100, 100_000]) {
    it(`a kill explodes for min(pct x maxHp, cap), maxHp ${victimMax}`, () => {
      const { s, ov, n } = setup(1e6, victimMax);
      processDeaths(s);
      // neighbour sits on the edge of the radius: edge falloff 0.5
      expect(lost(n)).toBeCloseTo(Math.min(ov.pct * victimMax, ov.cap) * 0.5);
      expect(ofType(drainEvents(s), 'explode')[0]).toMatchObject({ kind: 'overload', r: ov.radius });
    });
  }

  it('chain reaction over a dense pack terminates and counts every kill once', () => {
    const s = arena();
    originTurret(s, 'arc', 4, 'B');
    const es = Array.from({ length: 40 }, (_, i) => dummy(s, 5 + i * 0.5, 0, 'scuttler', { hp: 1, maxHp: 100, dist: 100 - i }));
    updateTurrets(s, FIXED_DT);
    processDeaths(s);
    expect(s.enemies).toHaveLength(0);
    expect(s.stats.kills).toBe(es.length);
  });

  it('kills by other turrets do not explode', () => {
    const s = arena();
    originTurret(s, 'arc', 4, 'A');
    dummy(s, 5, 0, 'raider', { hp: 1, maxHp: 100 });
    updateTurrets(s, FIXED_DT);
    drainEvents(s);
    processDeaths(s);
    expect(ofType(drainEvents(s), 'explode')).toHaveLength(0);
  });
});

describe('lance', () => {
  it('pierces everything within the beam width out to range, ignoring armor', () => {
    const s = arena();
    const t = originTurret(s, 'lance');
    const st = turretStats(t);
    const aim = dummy(s, 10, 0, 'walker', { ...small, hp: 2e6, maxHp: 2e6 });
    const on = [dummy(s, 4, LANCE_BEAM_WIDTH - 0.05, 'crawler', small), dummy(s, st.range - 0.5, -1, 'gunship', small)];
    const off = [
      dummy(s, 4, LANCE_BEAM_WIDTH + 0.05, 'raider', small),
      dummy(s, st.range + LANCE_BEAM_WIDTH + 0.1, 0, 'raider', small),
      dummy(s, -LANCE_BEAM_WIDTH - 0.1, 0, 'raider', small),
    ];
    combat(s, 1);
    for (const e of [aim, ...on]) expect(lost(e)).toBeCloseTo(st.damage);
    for (const e of off) expect(lost(e)).toBe(0);
  });

  it('defaults to the strongest target', () => {
    const s = arena();
    originTurret(s, 'lance');
    dummy(s, 10, 0, 'raider', { hp: 10, dist: 150 });
    const strong = dummy(s, 0, 10, 'raider', small);
    expect(ofType(combat(s, 1), 'fire')[0]!.targetIds).toEqual([strong.id]);
  });

  it('Prism ramps per consecutive hit, caps, and resets on target change; no pierce', () => {
    const s = arena();
    const t = originTurret(s, 'lance', 4, 'B', { mode: 'first' });
    const st = turretStats(t);
    const a = dummy(s, 5, 0, 'walker', { ...small, dist: 100 });
    const behind = dummy(s, 8, 0, 'raider', { ...small, dist: 1 });
    const hits: number[] = [];
    const shoot = (n: number) => {
      while (hits.length < n) for (const h of ofType(combat(s, 1), 'hit')) hits.push(h.dmg);
    };
    shoot(30);
    hits.forEach((d, i) => expect(d).toBeCloseTo(st.damage * (1 + Math.min(st.ramp!.max, st.ramp!.perHit * i))));
    expect(hits.at(-1)).toBeCloseTo(st.damage * (1 + st.ramp!.max));
    expect(lost(behind)).toBe(0);
    a.hp = 0;
    hits.length = 0;
    shoot(1);
    expect(hits[0]).toBeCloseTo(st.damage);
  });

  it('Prism ramp survives a stun and resets after 1 s without firing', () => {
    const s = arena();
    const t = originTurret(s, 'lance', 4, 'B');
    const st = turretStats(t);
    const e = dummy(s, 5, 0, 'walker');
    combat(s, 120);
    const hits = t.rampHits;
    expect(hits).toBeGreaterThan(0);
    t.stunT = 2.5;
    combat(s, 150);
    expect(t.rampHits).toBe(hits);
    t.stunT = 0;
    e.burrowed = true; // out of sight
    combat(s, 55);
    expect(t.rampHits).toBe(hits);
    combat(s, 10);
    expect(t.rampHits).toBe(0);
    e.burrowed = false;
    expect(ofType(combat(s, 1), 'hit')[0]!.dmg).toBeCloseTo(st.damage);
  });
});

describe('mortar', () => {
  it('shell lands after the flight time at the predicted point of a moving enemy', () => {
    const s = arena();
    addTurret(s, 0, 'mortar', 1, null, { x: -45, z: -16 });
    const e = spawnEnemy(s, 'raider', 'A', 5, small);
    expect(ofType(stepN(s, 1), 'fire')).toHaveLength(1);
    s.turrets[0]!.cooldown = 1e9;
    let steps = 0;
    let boom: { x: number; z: number } | undefined;
    let before = 0;
    while (!boom && steps < 200) {
      steps++;
      before = e.x;
      boom = ofType(stepN(s, 1), 'explode')[0];
    }
    expect(Math.abs(steps - MORTAR_FLIGHT_TIME * 60)).toBeLessThanOrEqual(2);
    // the blast knocks the target back, so compare with its position on the impact step, before knockback
    const atImpact = before + ENEMIES.raider.speed / 60;
    expect(Math.hypot(boom!.x - atImpact, boom!.z - e.z)).toBeLessThanOrEqual(0.5);
  });

  it('predictPosition follows the lane and includes the lateral offset', () => {
    const s = arena();
    const e = spawnEnemy(s, 'raider', 'A', 5, { offset: 1 });
    const p = predictPosition(s, e, 2);
    expect(p.x).toBeCloseTo(-60 + 5 + ENEMIES.raider.speed * 2);
    expect(p.z).toBeCloseTo(-27);
  });

  it('splashes ground only, knocks back, and Quake stuns', () => {
    const s = arena();
    const t = addTurret(s, 0, 'mortar', 4, 'B', { x: -60, z: -16 });
    const st = turretStats(t);
    const e = spawnEnemy(s, 'crawler', 'A', 10, small);
    const air = spawnEnemy(s, 'flitwing', 'N', 0, { ...small, x: e.x, z: e.z });
    combat(s, 1);
    e.stunT = 0;
    t.stunT = 0;
    t.cooldown = 1e9;
    const ev = combat(s, 70);
    expect(ofType(ev, 'explode')).toHaveLength(1);
    expect(lost(air)).toBe(0);
    expect(lost(e)).toBeGreaterThan(0);
    expect(e.dist).toBeCloseTo(10 - st.knockback! / ENEMIES.crawler.mass);
    expect(e.stunT).toBeCloseTo(st.stun!);
  });

  it('Cluster: exactly `count` bomblets within the scatter radius, deterministic per seed', () => {
    const shoot = (seed: number) => {
      const s = arena(seed);
      const t = originTurret(s, 'mortar', 4, 'A');
      const e = dummy(s, 12, 0);
      const ev = combat(s, 1);
      t.cooldown = 1e9;
      ev.push(...combat(s, 70));
      const aim = ofType(ev, 'fire')[0]!;
      return { b: turretStats(t).bomblets!, e, aim, booms: ofType(ev, 'explode').map((x) => ({ x: x.x, z: x.z })) };
    };
    const a = shoot(3);
    expect(a.booms).toHaveLength(a.b.count);
    for (const p of a.booms) expect(Math.hypot(p.x - a.aim.tx, p.z - a.aim.tz)).toBeLessThanOrEqual(a.b.scatter + 1e-9);
    expect(shoot(3).booms).toEqual(a.booms);
    expect(shoot(4).booms).not.toEqual(a.booms);
  });
});

describe('flak', () => {
  it('homing shell follows a moving target and applies airMult splash', () => {
    const s = arena();
    const t = originTurret(s, 'flak');
    const st = turretStats(t);
    const e = dummy(s, 12, 0, 'flitwing', small);
    combat(s, 1);
    t.cooldown = 1e9;
    e.z = 5;
    const boom = ofType(combat(s, 30), 'explode')[0]!;
    expect(boom.z).toBeCloseTo(5);
    expect(lost(e)).toBeCloseTo(st.damage * st.airMult!);
    expect(s.projectiles).toHaveLength(0);
  });

  it('shell still detonates at the last position if the target dies', () => {
    const s = arena();
    const t = originTurret(s, 'flak');
    const e = dummy(s, 12, 0, 'flitwing');
    combat(s, 1);
    t.cooldown = 1e9;
    e.hp = 0;
    const boom = ofType(combat(s, 60), 'explode')[0]!;
    expect(boom.x).toBeCloseTo(12);
  });

  const salvo = (n: number) => {
    const s = arena();
    const t = originTurret(s, 'flak', 4, 'B');
    const es = Array.from({ length: n }, (_, i) => dummy(s, 10 * Math.cos(i), 10 * Math.sin(i), 'flitwing', small));
    const fire = ofType(combat(s, 1), 'fire')[0]!;
    return { s, es, fire, count: turretStats(t).salvo! };
  };

  it('Seeker Pods pick distinct targets when enough are in range', () => {
    const { s, fire, count } = salvo(6);
    expect(fire.targetIds).toHaveLength(count);
    expect(new Set(fire.targetIds).size).toBe(count);
    expect(s.projectiles.filter((p) => p.kind === 'missile')).toHaveLength(count);
  });

  it('Seeker Pods spread the salvo over fewer targets', () => {
    const { fire, es, count } = salvo(2);
    expect(fire.targetIds).toHaveLength(count);
    expect(new Set(fire.targetIds)).toEqual(new Set(es.map((e) => e.id)));
  });
});

describe('stasis', () => {
  it('slows inside the field only; emitters do not stack; strongest wins; boss gets half', () => {
    const s = arena();
    const t = originTurret(s, 'stasis');
    const slow = turretStats(t).slow!;
    const inside = dummy(s, 3, 0, 'raider', { stunT: 0 });
    const outside = dummy(s, turretStats(t).range + 1, 0, 'raider', { stunT: 0 });
    const boss = dummy(s, 3, 1, 'leviathan', { stunT: 0 });
    combat(s, 1);
    expect(enemySpeed(inside)).toBeCloseTo(ENEMIES.raider.speed * (1 - slow));
    expect(enemySpeed(outside)).toBe(ENEMIES.raider.speed);
    expect(boss.slow).toBeCloseTo(slow);
    expect(enemySpeed(boss)).toBeCloseTo(ENEMIES.leviathan.speed * (1 - slow * BOSS_SLOW_FACTOR));
    addTurret(s, 1, 'stasis', 1, null, { x: 0, z: 0 });
    combat(s, 1);
    expect(inside.slow).toBeCloseTo(slow);
    addTurret(s, 2, 'stasis', 3, null, { x: 0, z: 0 });
    combat(s, 1);
    expect(inside.slow).toBeCloseTo(TURRETS.stasis.levels[2].slow!);
  });

  it('flags are cleared when the emitter is gone or stunned; never damages', () => {
    const s = arena();
    const t = originTurret(s, 'stasis', 4, 'B');
    const e = dummy(s, 3, 0);
    const ev = combat(s, 60);
    expect(e.resonance).toBe(true);
    expect(ofType(ev, 'hit')).toHaveLength(0);
    t.stunT = 1;
    combat(s, 1);
    expect(e.resonance).toBe(false);
    expect(e.slow).toBe(0);
  });

  it('Resonance boosts damage taken, without stacking', () => {
    const s = arena();
    originTurret(s, 'stasis', 4, 'B');
    addTurret(s, 2, 'stasis', 4, 'B', { x: 0, z: 0 });
    const p = addTurret(s, 1, 'pulse', 1, null, { x: 0, z: 0 });
    const e = dummy(s, 3, 0, 'raider', small);
    combat(s, 1);
    expect(lost(e)).toBeCloseTo(turretStats(p).damage * RESONANCE_MULT);
  });

  it('Cryo Lock stuns everything in the field on its interval; bosses are capped', () => {
    const s = arena();
    const t = originTurret(s, 'stasis', 4, 'A');
    const c = turretStats(t).cryoPulse!;
    const e = dummy(s, 3, 0, 'raider', { stunT: 0 });
    const boss = dummy(s, 3, 1, 'leviathan', { stunT: 0 });
    const out = dummy(s, 30, 0, 'raider', { stunT: 0 });
    combat(s, c.interval * 60 - 2);
    expect(e.stunT).toBe(0);
    combat(s, 3);
    expect(e.stunT).toBeCloseTo(c.stun);
    expect(boss.stunT).toBeCloseTo(Math.min(c.bossStun, BOSS_STUN_CAP));
    expect(out.stunT).toBe(0);
    e.stunT = 0;
    combat(s, c.interval * 60);
    expect(e.stunT).toBeCloseTo(c.stun);
  });
});

describe('turret stun and overcharge', () => {
  it('a stunned turret does not fire and recovers', () => {
    const s = arena();
    const t = originTurret(s, 'pulse', 1, null, { x: -55, z: -22 });
    spawnEnemy(s, 'raider', 'A', 5, { hp: 1e9, maxHp: 1e9, stunT: 1e9 });
    t.stunT = 1;
    expect(ofType(stepN(s, 59), 'fire')).toHaveLength(0);
    expect(ofType(stepN(s, 5), 'fire').length).toBeGreaterThan(0);
    expect(t.stunT).toBe(0);
  });

  const shots = (type: TurretType, overcharged: boolean) => {
    const s = arena();
    originTurret(s, type);
    dummy(s, 8, 0);
    if (overcharged) s.abilities.overcharge.activeT = 1e9;
    return ofType(combat(s, 600), 'fire').length;
  };

  for (const type of attackers) {
    it(`overcharge multiplies ${type} fire rate`, () => {
      expect(Math.abs(shots(type, true) - shots(type, false) * OVERCHARGE.rateMult)).toBeLessThanOrEqual(2);
    });
  }

  it('overcharge does not affect Stasis', () => {
    const cryo = (oc: boolean) => {
      const s = arena();
      originTurret(s, 'stasis', 4, 'A');
      if (oc) s.abilities.overcharge.activeT = 1e9;
      return ofType(combat(s, 60 * 13), 'fire').length;
    };
    expect(cryo(true)).toBe(cryo(false));
  });

  it('a stunned Gatling is paused, not idle: it keeps its spin-up', () => {
    const s = arena();
    const t = originTurret(s, 'pulse', 4, 'A');
    dummy(s, 5, 0);
    combat(s, Math.ceil(turretStats(t).spinUp! * 60) + 5);
    const spin = t.spin;
    t.stunT = 2.5; // combat() does not tick stun timers, so the turret stays stunned
    expect(ofType(combat(s, 150), 'fire')).toHaveLength(0);
    expect(t.spin).toBe(spin);
    expect(t.idleT).toBe(0);
  });
});
