import { describe, expect, it } from 'vitest';
import { COMBO_CALLOUTS, COMBO_TIERS, COMBO_WINDOW, SPLASH_EDGE } from '../../src/sim/constants';
import { CANNON_FLIGHT_TIME, CANNON_LEVELS, ORBITAL, OVERCHARGE } from '../../src/sim/data/abilities';
import { ENEMIES, ENEMY_TYPES } from '../../src/sim/data/enemies';
import { comboBonus, comboTier, registerKill, updateCombo } from '../../src/sim/combo';
import { castOrbital, castOvercharge, fireCannon, upgradeCannon } from '../../src/sim/commands';
import { processDeaths } from '../../src/sim/step';
import { drainEvents } from '../../src/sim/events';
import { SCAR, arena, ofType, spawnEnemy, stepN } from './helpers';

const big = { hp: 1e6, maxHp: 1e6, stunT: 1e9 };

describe('Bastion Cannon', () => {
  it('shell lands after the flight time, splashes ground and air, then recharges', () => {
    const s = arena();
    const g = spawnEnemy(s, 'raider', 'A', 10, big);
    const a = spawnEnemy(s, 'flitwing', 'N', 0, { ...big });
    const lv = CANNON_LEVELS[0]!;
    // park the flyer near the impact point (flyers' positions are recomputed, so aim at it separately)
    expect(fireCannon(s, g.x, g.z)).toEqual({ ok: true });
    expect(fireCannon(s, g.x, g.z)).toEqual({ ok: false, reason: 'cooldown' });
    stepN(s, Math.round(CANNON_FLIGHT_TIME * 60) - 1);
    expect(g.hp).toBe(g.maxHp);
    stepN(s, 2);
    expect(g.maxHp - g.hp).toBeCloseTo(lv.damage);
    stepN(s, Math.ceil(lv.cooldown * 60));
    expect(s.abilities.cannon.cd).toBe(0);
    expect(fireCannon(s, a.x, a.z)).toEqual({ ok: true });
    stepN(s, Math.round(CANNON_FLIGHT_TIME * 60) + 1);
    expect(a.hp).toBeLessThan(a.maxHp);
  });

  it('rejects non-finite input and clamps to the play area', () => {
    const s = arena();
    expect(fireCannon(s, NaN, 0)).toEqual({ ok: false, reason: 'invalid' });
    expect(fireCannon(s, 0, Infinity)).toEqual({ ok: false, reason: 'invalid' });
    expect(fireCannon(s, 1e9, -1e9).ok).toBe(true);
    expect(s.projectiles[0]).toMatchObject({ tx: SCAR.bounds.max.x, tz: SCAR.bounds.min.z });
  });

  it('upgrade costs and levels; maxLevel at the top; shots use the new level', () => {
    const s = arena();
    for (let i = 1; i < CANNON_LEVELS.length; i++) {
      const m = s.money;
      expect(upgradeCannon(s)).toEqual({ ok: true });
      expect(s.money).toBe(m - CANNON_LEVELS[i]!.cost);
    }
    expect(upgradeCannon(s)).toEqual({ ok: false, reason: 'maxLevel' });
    fireCannon(s, 0, 0);
    const top = CANNON_LEVELS.at(-1)!;
    expect(s.projectiles[0]!.stats).toMatchObject({ damage: top.damage, splash: top.splash });
    expect(s.abilities.cannon.cd).toBe(top.cooldown);
    const poor = arena();
    poor.money = 0;
    expect(upgradeCannon(poor)).toEqual({ ok: false, reason: 'money' });
    expect(poor.abilities.cannon.level).toBe(1);
  });
});

describe('Orbital Lance', () => {
  it('strikes after the delay with falloff and armor pierce, then cools down', () => {
    const s = arena();
    const centre = spawnEnemy(s, 'walker', 'A', 10, big);
    const edge = spawnEnemy(s, 'walker', 'A', 10 + ORBITAL.radius, big);
    const out = spawnEnemy(s, 'walker', 'A', 10 + ORBITAL.radius + 0.1, big);
    expect(castOrbital(s, centre.x, centre.z)).toEqual({ ok: true });
    expect(castOrbital(s, 0, 0)).toEqual({ ok: false, reason: 'cooldown' });
    stepN(s, Math.round(ORBITAL.delay * 60) - 1);
    expect(centre.hp).toBe(centre.maxHp);
    stepN(s, 2);
    expect(centre.maxHp - centre.hp).toBeCloseTo(ORBITAL.damage);
    expect(edge.maxHp - edge.hp).toBeCloseTo(ORBITAL.damage * SPLASH_EDGE);
    expect(out.hp).toBe(out.maxHp);
    stepN(s, ORBITAL.cooldown * 60 - 60);
    expect(castOrbital(s, 0, 0)).toEqual({ ok: false, reason: 'cooldown' });
    stepN(s, 60);
    expect(castOrbital(s, 0, 0)).toEqual({ ok: true });
  });
});

describe('Overcharge', () => {
  it('is active for its duration and cools down from cast', () => {
    const s = arena();
    expect(castOvercharge(s)).toEqual({ ok: true });
    const ev = drainEvents(s);
    expect(ofType(ev, 'overcharge')).toEqual([{ t: 'overcharge', on: true }]);
    const first = stepN(s, OVERCHARGE.duration * 60 - 2);
    expect(s.abilities.overcharge.activeT).toBeGreaterThan(0);
    expect(ofType(first, 'overcharge')).toHaveLength(0);
    expect(ofType(stepN(s, 4), 'overcharge')).toEqual([{ t: 'overcharge', on: false }]);
    expect(s.abilities.overcharge.activeT).toBe(0);
    stepN(s, (OVERCHARGE.cooldown - OVERCHARGE.duration) * 60 - 60);
    expect(castOvercharge(s)).toEqual({ ok: false, reason: 'cooldown' });
    stepN(s, 120);
    expect(castOvercharge(s)).toEqual({ ok: true });
  });
});

describe('combo', () => {
  it('kills within the window increment; a gap resets; best tracks the max', () => {
    const s = arena();
    registerKill(s);
    updateCombo(s, COMBO_WINDOW - 0.01);
    registerKill(s);
    expect(s.combo.count).toBe(2);
    updateCombo(s, COMBO_WINDOW);
    expect(s.combo.count).toBe(0);
    registerKill(s);
    expect(s.combo.count).toBe(1);
    expect(s.combo.best).toBe(2);
  });

  it('tiers at the thresholds', () => {
    expect(comboTier(COMBO_TIERS[0] - 1)).toBe(0);
    COMBO_TIERS.forEach((n, i) => {
      expect(comboTier(n - 1)).toBe(i);
      expect(comboTier(n)).toBe(i + 1);
    });
  });

  it('bounty bonus = floor(bounty x 0.1 x tier) for every enemy', () => {
    for (const t of ENEMY_TYPES) for (let tier = 0; tier <= 3; tier++) {
      const b = ENEMIES[t].bounty;
      expect(comboBonus(b, tier)).toBe(Math.floor((b * tier) / 10));
    }
  });

  it('callouts fire exactly at 5, 10, 20, 40', () => {
    const s = arena();
    const calls: [number, string][] = [];
    for (let i = 0; i < 60; i++) {
      registerKill(s);
      for (const e of ofType(drainEvents(s), 'combo')) if (e.callout) calls.push([e.count, e.callout]);
    }
    expect(Object.keys(COMBO_CALLOUTS).map(Number)).toEqual([5, 10, 20, 40]);
    expect(calls).toEqual(Object.entries(COMBO_CALLOUTS).map(([k, v]) => [Number(k), v]));
  });

  it('deaths pay bounty plus the tier bonus and report it on the death event', () => {
    const s = arena();
    const n = COMBO_TIERS[0] + 2;
    for (let i = 0; i < n; i++) spawnEnemy(s, 'shieldbearer', 'A', 10, { hp: 0 });
    const m = s.money;
    drainEvents(s);
    processDeaths(s);
    const ev = drainEvents(s);
    const deaths = ofType(ev, 'death');
    expect(deaths).toHaveLength(n);
    const b = ENEMIES.shieldbearer.bounty;
    deaths.forEach((d, i) => expect(d.bounty).toBe(b + comboBonus(b, comboTier(i + 1))));
    const total = deaths.reduce((a, d) => a + d.bounty, 0);
    expect(s.money).toBe(m + total);
    expect(s.stats.earned).toBe(total);
    expect(ofType(ev, 'money').at(-1)!.total).toBe(s.money);
  });

  it('the window holds across real steps', () => {
    const kill = (gapSteps: number) => {
      const s = arena();
      spawnEnemy(s, 'raider', 'A', 10, { hp: 0 });
      stepN(s, 1);
      stepN(s, gapSteps);
      spawnEnemy(s, 'raider', 'A', 10, { hp: 0 });
      stepN(s, 1);
      return s.combo.count;
    };
    expect(kill(COMBO_WINDOW * 60 - 3)).toBe(2);
    expect(kill(COMBO_WINDOW * 60 + 1)).toBe(1);
  });
});
