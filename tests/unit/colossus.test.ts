// P3-E Sand Colossus: plate order / HP accounting, core damage gating, pods (on-lane, counted in the wave),
// stun cap, never burrows, wave tables, determinism, bot, presentation registries.
import { describe, expect, it } from 'vitest';
import { BOSS_STUN_CAP } from '../../src/sim/constants';
import { applyDamage, applyStun } from '../../src/sim/damage';
import { ENEMIES } from '../../src/sim/data/enemies';
import { COLOSSUS_CYCLE as C } from '../../src/sim/data/enemies/colossus';
import { GLASSPAN_WAVES } from '../../src/sim/data/waves/glasspan';
import { TWINMAW_WAVES } from '../../src/sim/data/waves/twinmaw';
import { BOSSES } from '../../src/sim/bosses';
import { currentPlate, platesLeft } from '../../src/sim/bosses/colossus';
import { forceSurface } from '../../src/sim/boss';
import { createBot, botTick } from '../../src/sim/bot';
import { exposedColossus } from '../../src/sim/bot/abilities';
import { laneOf, mapOf } from '../../src/sim/map';
import { pointAt } from '../../src/sim/path';
import { createGame } from '../../src/sim/state';
import { step } from '../../src/sim/step';
import { toSnapshot } from '../../src/sim/snapshot';
import { FIXED_DT } from '../../src/sim/constants';
import { ENEMY_FX } from '../../src/fx/kinds';
import { ENEMY_SFX } from '../../src/audio/kinds';
import { ENEMY_MODELS } from '../../src/render/models/enemies';
import { ENEMY_ICON } from '../../src/ui/icons';
import type { Enemy, GameState } from '../../src/sim/types';
import { arena, ofType, spawnEnemy, stepN } from './helpers';

const hit = (s: GameState, e: Enemy, dmg: number, ap = 0) => applyDamage(s, e, dmg, { src: 'lance', turretId: 1, armorPierce: ap });

describe('Sand Colossus: data', () => {
  it('is an available boss, never rolled in endless, never burrows', () => {
    const d = ENEMIES.colossus;
    expect(d.name).toBe('Sand Colossus');
    expect(d.available && d.boss).toBe(true);
    expect(d.endlessWeight).toBeUndefined();
    expect(d.spawnBurrowed).toBeFalsy();
    expect(BOSSES.colossus?.forceSurface).toBeUndefined();
  });

  it('is the wave-20 boss on Glasspan and Twin Maw; the Leviathan keeps wave 10', () => {
    for (const waves of [GLASSPAN_WAVES, TWINMAW_WAVES]) {
      expect(waves[19]!.groups.map((g) => g.type)).toContain('colossus');
      expect(waves[19]!.groups.map((g) => g.type)).not.toContain('leviathan');
      expect(waves[9]!.groups.map((g) => g.type)).toContain('leviathan');
    }
  });
});

describe('Sand Colossus: plates', () => {
  it('spawns with three full plates scaled to its max HP', () => {
    const s = arena();
    const e = spawnEnemy(s, 'colossus', 'A', 10);
    expect(e.data!.pm).toBeCloseTo(e.maxHp * C.plateFrac);
    expect([e.data!.p0, e.data!.p1, e.data!.p2]).toEqual([e.data!.pm, e.data!.pm, e.data!.pm]);
    expect(currentPlate(e)).toBe(0);
    expect(platesLeft(e)).toBe(3);
  });

  it('plates break in order 0 → 1 → 2, each with one plateBreak event; overflow is lost', () => {
    const s = arena();
    const e = spawnEnemy(s, 'colossus', 'A', 10);
    const pm = e.data!.pm!;
    const order: number[] = [];
    for (let i = 0; i < 3; i++) {
      hit(s, e, pm * 2, 1); // armour pierced: exactly pm*2 reaches the plate
      order.push(...ofType(s.events.splice(0), 'plateBreak').map((ev) => ev.plate));
      expect(platesLeft(e)).toBe(2 - i);
    }
    expect(order).toEqual([0, 1, 2]);
    expect(currentPlate(e)).toBe(-1);
  });

  it('a plate absorbs the hit after armour; only coreLeak of it reaches the core', () => {
    const s = arena();
    const e = spawnEnemy(s, 'colossus', 'A', 10);
    const armor = ENEMIES.colossus.armor;
    const before = e.hp;
    const pm = e.data!.pm!;
    hit(s, e, 100);
    expect(e.data!.p0).toBeCloseTo(pm - (100 - armor));
    expect(before - e.hp).toBeCloseTo((100 - armor) * C.coreLeak);
    expect(e.data!.p1).toBe(pm);
  });

  it('with every plate off, hits land on the core in full (minus armour)', () => {
    const s = arena();
    const e = spawnEnemy(s, 'colossus', 'A', 10);
    e.data!.p0 = e.data!.p1 = e.data!.p2 = 0;
    const before = e.hp;
    hit(s, e, 100);
    expect(before - e.hp).toBeCloseTo(100 - ENEMIES.colossus.armor);
  });

  it('plate hits count as damage dealt', () => {
    const s = arena();
    const e = spawnEnemy(s, 'colossus', 'A', 10);
    hit(s, e, 100, 1);
    expect(s.stats.damageDealt).toBeCloseTo(100 + 100 * C.coreLeak);
  });

  it('a break staggers it for at most the boss stun cap; stuns stay capped', () => {
    const s = arena();
    const e = spawnEnemy(s, 'colossus', 'A', 10);
    hit(s, e, e.data!.pm! * 2, 1);
    expect(e.stunT).toBeGreaterThan(0);
    expect(e.stunT).toBeLessThanOrEqual(BOSS_STUN_CAP);
    applyStun(e, 5);
    expect(e.stunT).toBeLessThanOrEqual(BOSS_STUN_CAP);
    expect(forceSurface(s, e)).toBe(false);
  });
});

describe('Sand Colossus: pods', () => {
  it('launches a volley at podFirst, the scuttlers land podFlight later on the lane ahead and count toward its wave', () => {
    const s = arena();
    const e = spawnEnemy(s, 'colossus', 'A', 5);
    const rem0 = s.waveRemaining[e.wave] ?? 0;
    const launchSteps = Math.ceil(C.podFirst / FIXED_DT) + 1;
    const ev = stepN(s, launchSteps);
    const launches = ofType(ev, 'podLaunch');
    expect(launches).toHaveLength(C.podsPerVolley);
    expect(s.enemies.filter((x) => x.type === 'scuttler')).toHaveLength(0);
    stepN(s, Math.ceil(C.podFlight / FIXED_DT) + 1);
    const pups = s.enemies.filter((x) => x.type === 'scuttler');
    expect(pups).toHaveLength(C.podsPerVolley * C.podScuttlers);
    // the first pod lands on its own lane, ahead of it; the volley spreads over the map's ground lanes (The Scar: A, B)
    expect(pups.filter((p) => p.lane === 'A')).toHaveLength(C.podScuttlers);
    for (const p of pups) {
      expect(mapOf(s).groundLanes).toContain(p.lane);
      if (p.lane === 'A') expect(p.dist).toBeGreaterThan(e.dist);
      expect(p.dist).toBeLessThan(laneOf(s, p.lane).length);
      expect(p.wave).toBe(e.wave);
    }
    expect(s.waveRemaining[e.wave]).toBe(rem0 + pups.length);
    // the launch events point at the landing spots
    for (const l of launches) {
      const near = pups.some((p) => { const q = pointAt(laneOf(s, p.lane), p.dist); return Math.hypot(q.x - l.tx, q.z - l.tz) < 2; });
      expect(near).toBe(true);
    }
  });

  it('on Twin Maw the volley covers both ground lanes', () => {
    const s = createGame({ seed: 3, map: 'twinmaw', startMoney: 100_000 });
    s.phase = 'playing';
    s.wave = 1;
    s.countdown = -1;
    const e = spawnEnemy(s, 'colossus', 'A', 5);
    stepN(s, Math.ceil((C.podFirst + C.podFlight) / FIXED_DT) + 2);
    const lanes = new Set(s.enemies.filter((x) => x.type === 'scuttler').map((x) => x.lane));
    expect([...lanes].sort()).toEqual([...mapOf(s).groundLanes].sort());
    expect(e.hp).toBeGreaterThan(0);
  });

  it('a colossus that dies with pods in the air takes them with it', () => {
    const s = arena();
    const e = spawnEnemy(s, 'colossus', 'A', 5);
    stepN(s, Math.ceil(C.podFirst / FIXED_DT) + 1);
    e.data!.p0 = e.data!.p1 = e.data!.p2 = 0;
    hit(s, e, e.hp * 10, 1);
    stepN(s, Math.ceil(C.podFlight / FIXED_DT) + 2);
    expect(s.enemies.filter((x) => x.type === 'scuttler')).toHaveLength(0);
  });
});

describe('Sand Colossus: runs', () => {
  function finale(seed: number): GameState {
    const s = createGame({ seed, map: 'glasspan', startWave: 20, startMoney: 30_000, god: true });
    const bot = createBot();
    for (let i = 0; i < 90 * 60; i++) { botTick(bot, s); step(s, FIXED_DT); s.events.length = 0; }
    return s;
  }

  it('the Glasspan finale is deterministic', () => {
    expect(JSON.stringify(toSnapshot(finale(4)))).toBe(JSON.stringify(toSnapshot(finale(4))));
  });

  it('the bot aims the orbital at an exposed core', () => {
    const s = arena();
    const e = spawnEnemy(s, 'colossus', 'A', 20);
    expect(exposedColossus(s)).toBeNull();
    e.data!.p0 = e.data!.p1 = e.data!.p2 = 0;
    expect(exposedColossus(s)).toBe(e);
    const bot = createBot();
    s.abilities.orbital.cd = 0;
    botTick(bot, s);
    expect(s.abilities.orbital.pending).not.toBeNull();
    expect(Math.hypot(s.abilities.orbital.pending!.x - e.x, s.abilities.orbital.pending!.z - e.z)).toBeLessThan(3);
  });
});

describe('Sand Colossus: presentation', () => {
  it('has a model with parts, fx (death + plate / pod events), sounds and a glyph', () => {
    expect(ENEMY_MODELS.colossus.parts).toBeTypeOf('function');
    expect(ENEMY_FX.colossus?.onDeath).toBeTypeOf('function');
    expect(ENEMY_FX.colossus?.onEvent).toBeTypeOf('function');
    expect(ENEMY_SFX.colossus?.death).toBeTypeOf('function');
    expect(ENEMY_SFX.colossus?.onEvent).toBeTypeOf('function');
    expect(ENEMY_ICON.colossus).toMatch(/^<svg/);
  });
});
