import { describe, expect, it } from 'vitest';
import {
  OVERKILL_FRACTION, RESONANCE_MULT, SHIELD_BREAK_STAGGER, SHIELD_REGEN_DELAY, SHIELD_REGEN_RATE,
  SPLASH_EDGE,
} from '../../src/sim/constants';
import { applyDamage, applyKnockback, applySplash, applyStun, splashFalloff } from '../../src/sim/damage';
import { ENEMIES } from '../../src/sim/data/enemies';
import { drainEvents } from '../../src/sim/events';
import { arena, ofType, spawnEnemy, stepN } from './helpers';

const opts = { src: 'pulse' as const, turretId: -1 };

describe('damage formula (DESIGN 4.3)', () => {
  it('no shield, no armor: exactly base', () => {
    const s = arena();
    const e = spawnEnemy(s, 'raider', 'A', 10);
    applyDamage(s, e, 7, opts);
    expect(e.hp).toBe(e.maxHp - 7);
    expect(s.stats.damageDealt).toBe(7);
  });

  it('armor subtracts, AP scales it, minimum 1', () => {
    const s = arena();
    const armor = ENEMIES.walker.armor;
    const hit = (base: number, armorPierce: number) => {
      const e = spawnEnemy(s, 'walker', 'A', 10);
      applyDamage(s, e, base, { ...opts, armorPierce });
      return e.maxHp - e.hp;
    };
    expect(hit(100, 0)).toBeCloseTo(100 - armor);
    expect(hit(100, 0.6)).toBeCloseTo(100 - armor * 0.4);
    expect(hit(100, 1)).toBeCloseTo(100);
    expect(hit(1, 0)).toBeCloseTo(1);
    expect(hit(armor, 0)).toBeCloseTo(1);
  });

  it('shield absorbs first and shieldMult scales shield damage only', () => {
    const s = arena();
    const e = spawnEnemy(s, 'shieldbearer', 'A', 10);
    applyDamage(s, e, 5, { ...opts, shieldMult: 3 });
    expect(e.shield).toBeCloseTo(e.maxShield - 15);
    expect(e.hp).toBe(e.maxHp);
    const hit = ofType(drainEvents(s), 'hit')[0]!;
    expect(hit).toMatchObject({ dmg: 15, shield: true });
  });

  it('overflow is converted back by /shieldMult, then reduced by armor; shieldBreak once with stagger', () => {
    const s = arena();
    const armor = ENEMIES.walker.armor;
    const e = spawnEnemy(s, 'walker', 'A', 10, { shield: 30, maxShield: 30 });
    applyDamage(s, e, 40, { ...opts, shieldMult: 3 }); // 120 shield dmg: 90 overflow -> 30 hp-side
    expect(e.shield).toBe(0);
    expect(e.maxHp - e.hp).toBeCloseTo(30 - armor);
    expect(e.stunT).toBeCloseTo(SHIELD_BREAK_STAGGER);
    applyDamage(s, e, 40, { ...opts, shieldMult: 3 });
    expect(ofType(drainEvents(s), 'shieldBreak')).toHaveLength(1);
  });

  it('exact depletion deals 0 HP damage', () => {
    const s = arena();
    const e = spawnEnemy(s, 'shieldbearer', 'A', 10, { shield: 30 });
    applyDamage(s, e, 10, { ...opts, shieldMult: 3 });
    expect(e.shield).toBe(0);
    expect(e.hp).toBe(e.maxHp);
    expect(ofType(drainEvents(s), 'shieldBreak')).toHaveLength(1);
  });

  it('airMult applies to flyers only', () => {
    const s = arena();
    const air = spawnEnemy(s, 'flitwing', 'N', 10);
    const ground = spawnEnemy(s, 'raider', 'A', 10);
    applyDamage(s, air, 10, { ...opts, airMult: 2.5 });
    applyDamage(s, ground, 10, { ...opts, airMult: 2.5 });
    expect(air.maxHp - air.hp).toBeCloseTo(25);
    expect(ground.maxHp - ground.hp).toBeCloseTo(10);
  });

  it('resonance multiplies once', () => {
    const s = arena();
    const e = spawnEnemy(s, 'raider', 'A', 10, { resonance: true });
    applyDamage(s, e, 10, opts);
    expect(e.maxHp - e.hp).toBeCloseTo(10 * RESONANCE_MULT);
  });

  it('dead, burrowed and non-positive damage are ignored', () => {
    const s = arena();
    const dead = spawnEnemy(s, 'raider', 'A', 10, { hp: 0 });
    const boss = spawnEnemy(s, 'leviathan', 'A', 10);
    expect(boss.burrowed).toBe(true);
    drainEvents(s);
    expect(applyDamage(s, dead, 10, opts)).toBe(0);
    expect(applyDamage(s, boss, 10, opts)).toBe(0);
    expect(applyDamage(s, spawnEnemy(s, 'raider', 'A', 10), 0, opts)).toBe(0);
    expect(boss.hp).toBe(boss.maxHp);
    expect(ofType(drainEvents(s), 'hit')).toHaveLength(0);
  });

  it('overkill iff killing HP damage >= 50% of max HP; hp clamps at 0', () => {
    const s = arena();
    const kill = (hpBefore: number, base: number) => {
      const e = spawnEnemy(s, 'raider', 'A', 10, { hp: hpBefore, maxHp: 100 });
      applyDamage(s, e, base, opts);
      expect(e.hp).toBe(0);
      return e.overkill;
    };
    expect(kill(50, 100 * OVERKILL_FRACTION)).toBe(true);
    expect(kill(49, 100 * OVERKILL_FRACTION - 0.5)).toBe(false);
    expect(kill(1, 90)).toBe(true);
  });
});

describe('splash', () => {
  it('falloff: 1 to half radius, linear to the edge value, 0 outside', () => {
    expect(splashFalloff(0, 4)).toBe(1);
    expect(splashFalloff(2, 4)).toBe(1);
    expect(splashFalloff(3, 4)).toBeCloseTo((1 + SPLASH_EDGE) / 2);
    expect(splashFalloff(4, 4)).toBeCloseTo(SPLASH_EDGE);
    expect(splashFalloff(4.001, 4)).toBe(0);
    expect(splashFalloff(0, 0)).toBe(0);
  });

  it('applySplash damages by distance, filters air/ground and counts kills', () => {
    const s = arena();
    const big = { hp: 1000, maxHp: 1000 };
    const centre = spawnEnemy(s, 'raider', 'A', 10, big);
    const edge = spawnEnemy(s, 'raider', 'A', 14, big);
    const out = spawnEnemy(s, 'raider', 'A', 14.1, big);
    const air = spawnEnemy(s, 'flitwing', 'N', 0, { ...big, x: centre.x, z: centre.z });
    const weak = spawnEnemy(s, 'raider', 'A', 10, { hp: 1 });
    const kills = applySplash(s, centre.x, centre.z, 4, 100, { src: 'mortar', turretId: 1, hitAir: false, hitGround: true });
    expect(kills).toBe(1);
    expect(weak.hp).toBe(0);
    expect(1000 - centre.hp).toBeCloseTo(100);
    expect(1000 - edge.hp).toBeCloseTo(100 * SPLASH_EDGE);
    expect(out.hp).toBe(1000);
    expect(air.hp).toBe(1000);
    applySplash(s, centre.x, centre.z, 4, 100, { src: 'flak', turretId: 1, hitAir: true, hitGround: false });
    expect(air.hp).toBeLessThan(1000);
    expect(1000 - centre.hp).toBeCloseTo(100);
  });
});

describe('knockback and stun', () => {
  it('knockback = amount / mass along the lane, clamped at 0', () => {
    const s = arena();
    const e = spawnEnemy(s, 'crawler', 'A', 10);
    expect(applyKnockback(s, e, 1.5)).toBeCloseTo(1.5 / ENEMIES.crawler.mass);
    expect(e.dist).toBeCloseTo(10 - 1.5 / ENEMIES.crawler.mass);
    expect(e.x).toBeCloseTo(-60 + e.dist);
    applyKnockback(s, e, 1e6);
    expect(e.dist).toBe(0);
  });

  it('flyers and bosses are immune', () => {
    const s = arena();
    for (const e of [spawnEnemy(s, 'flitwing', 'N', 20), spawnEnemy(s, 'gunship', 'S', 20), spawnEnemy(s, 'leviathan', 'A', 20, { burrowed: false })]) {
      expect(applyKnockback(s, e, 5)).toBe(0);
      expect(e.dist).toBe(20);
    }
  });

  it('stun keeps the longest duration', () => {
    const s = arena();
    const e = spawnEnemy(s, 'raider', 'A', 10);
    applyStun(e, 1);
    applyStun(e, 0.4);
    expect(e.stunT).toBe(1);
  });
});

describe('shield regen', () => {
  it('starts after the delay at the configured rate, caps at max, and damage resets it', () => {
    const s = arena();
    const e = spawnEnemy(s, 'shieldbearer', 'A', 1, { shield: 10, sinceHit: 0, stunT: 1e9 });
    const frames = Math.floor(SHIELD_REGEN_DELAY * 60);
    stepN(s, frames - 2);
    expect(e.shield).toBe(10);
    stepN(s, 2 + 60);
    expect(e.shield - 10).toBeCloseTo(e.maxShield * SHIELD_REGEN_RATE, 0);
    stepN(s, 600);
    expect(e.shield).toBe(e.maxShield);
    applyDamage(s, e, 20, opts);
    const after = e.shield;
    stepN(s, frames - 2);
    expect(e.shield).toBe(after);
  });
});
