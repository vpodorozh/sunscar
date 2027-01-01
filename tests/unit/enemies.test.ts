import { describe, expect, it } from 'vitest';
import type { LaneId } from '../../src/sim/types';
import {
  AIR_OFFSET, ENEMY_CAP, FINAL_WAVE, GROUND_OFFSET, NEXT_WAVE_TIMER, STORM_RANGE_MULT,
} from '../../src/sim/constants';
import { ENEMIES, ENEMY_TYPES, hpMult } from '../../src/sim/data/enemies';
import { ENDLESS, ELDER_HP_SCALE, VETERAN_HP_SCALE, YOUNG_HP_SCALE, WAVES, clearBonus } from '../../src/sim/data/waves';
import { callNextWave, continueEndless, startGame } from '../../src/sim/commands';
import { spawnEnemy as simSpawn } from '../../src/sim/enemies';
import { createGame } from '../../src/sim/state';
import { budget, generateEndlessWave, getWaveDef, isBossWave, startNextWave, updateSpawners } from '../../src/sim/waves';
import { effectiveRange, turretStats } from '../../src/sim/turrets';
import type { GameState, WaveGroup } from '../../src/sim/types';
import { LANES, arena, ofType, originTurret, spawnEnemy, stepN } from './helpers';
const LANE_IDS: LaneId[] = ['A', 'B', 'N', 'S'];

const playing = (seed = 1): GameState => {
  const s = createGame({ seed });
  startGame(s);
  callNextWave(s);
  s.events.length = 0;
  return s;
};

describe('enemy movement and leaks', () => {
  it('advances speed x time along its lane', () => {
    const s = arena();
    const es = ENEMY_TYPES.filter((t) => !ENEMIES[t].spawnBurrowed).map((t) => // burrowers move at burrowSpeed
      spawnEnemy(s, t, ENEMIES[t].flying ? 'N' : 'A', 1));
    stepN(s, 120);
    for (const e of es) {
      expect(e.dist).toBeCloseTo(1 + ENEMIES[e.type].speed * 2, 6);
    }
  });

  it('spawn offsets stay within the ground / air bounds', () => {
    const s = arena();
    for (let i = 0; i < 300; i++) {
      expect(Math.abs(simSpawn(s, 'raider', 'A', 1).offset)).toBeLessThanOrEqual(GROUND_OFFSET);
      expect(Math.abs(simSpawn(s, 'flitwing', 'N', 1).offset)).toBeLessThanOrEqual(AIR_OFFSET);
    }
    expect(simSpawn(s, 'leviathan', 'A', 1).offset).toBe(0);
  });

  it('HP and shield scale by hpMult; armor does not live on the enemy', () => {
    const s = arena();
    const e = simSpawn(s, 'shieldbearer', 'A', 10);
    expect(e.hp).toBeCloseTo(ENEMIES.shieldbearer.hp * hpMult(10));
    expect(e.maxShield).toBeCloseTo(ENEMIES.shieldbearer.shield * hpMult(10));
  });

  for (const lane of LANE_IDS) {
    it(`leaking from lane ${lane} costs core, removes the enemy and pays no bounty`, () => {
      const s = arena();
      const type = lane === 'N' || lane === 'S' ? 'gunship' : 'crawler';
      spawnEnemy(s, type, lane, LANES[lane].length - 0.01);
      const money = s.money;
      const core = s.coreHp;
      const ev = stepN(s, 1);
      expect(ofType(ev, 'leak')).toEqual([expect.objectContaining({ dmg: ENEMIES[type].leak, coreHp: core - ENEMIES[type].leak })]);
      expect(s.enemies).toHaveLength(0);
      expect(s.coreHp).toBe(core - ENEMIES[type].leak);
      expect(s.stats.leaks).toBe(1);
      expect(s.stats.kills).toBe(0);
      expect(s.money).toBe(money + clearBonus(1)); // only the wave bonus
    });
  }

  it('core 0 loses once; god prevents it', () => {
    const leak = (god: boolean) => {
      const s = arena();
      s.config.god = god;
      s.coreHp = 1;
      spawnEnemy(s, 'walker', 'A', LANES.A.length - 0.01);
      const ev = stepN(s, 120);
      return { s, over: ofType(ev, 'gameOver') };
    };
    const a = leak(false);
    expect(a.s.phase).toBe('lost');
    expect(a.s.coreHp).toBe(0);
    expect(a.over).toEqual([{ t: 'gameOver', won: false }]);
    const tick = a.s.tick;
    stepN(a.s, 10);
    expect(a.s.tick).toBe(tick);
    const b = leak(true);
    expect(b.s.phase).toBe('playing');
    expect(b.s.coreHp).toBe(1);
    expect(b.over).toHaveLength(0);
  });

  it('a stunned enemy does not move until the stun expires', () => {
    const s = arena();
    const e = spawnEnemy(s, 'raider', 'A', 5, { stunT: 1 });
    stepN(s, 59);
    expect(e.dist).toBe(5);
    stepN(s, 61);
    expect(e.dist).toBeGreaterThan(5 + ENEMIES.raider.speed * 0.9);
  });
});

describe('hpMult', () => {
  const f = (w: number) => 1 + 0.12 * (w - 1) + 0.006 * (w - 1) ** 2;
  it('matches DESIGN 5 and compounds 10% per endless wave', () => {
    expect(hpMult(1)).toBe(1);
    expect(hpMult(10)).toBeCloseTo(f(10));
    expect(hpMult(20)).toBeCloseTo(f(20));
    for (const w of [21, 25, 40]) expect(hpMult(w)).toBeCloseTo(f(20) * 1.1 ** (w - 20));
  });
});

describe('spawner', () => {
  /** Run only the spawner and record (time step, type, lane). */
  const record = (w: number) => {
    const s = createGame({ seed: 1, startWave: w });
    startGame(s);
    startNextWave(s);
    s.events.length = 0;
    const out: { i: number; type: string; lane: string; id: number }[] = [];
    for (let i = 0; i < 60 * 120 && s.spawners.length; i++) {
      updateSpawners(s, 1 / 60);
      for (const e of s.events) if (e.t === 'spawn') out.push({ i, type: e.type, lane: e.lane, id: e.id });
      s.events.length = 0;
      s.enemies.length = 0;
    }
    return { s, out };
  };

  it('wave 1 spawns exactly the table count at the table interval', () => {
    const g = WAVES[0]!.groups[0]!;
    const { out } = record(1);
    expect(out).toHaveLength(g.count);
    for (let i = 1; i < out.length; i++) expect(Math.abs(out[i]!.i - out[i - 1]!.i - g.interval * 60)).toBeLessThanOrEqual(1);
  });

  it('respects delay and alternates lanes, for every wave', () => {
    for (let w = 1; w <= FINAL_WAVE; w++) {
      const def = WAVES[w - 1]!;
      const { out } = record(w);
      expect(out).toHaveLength(def.groups.reduce((a, g) => a + g.count, 0));
      const seen = new Set<WaveGroup>();
      for (const g of def.groups) {
        const same = def.groups.filter((x) => x.type === g.type);
        if (same.length > 1 || seen.has(g)) continue;
        const mine = out.filter((o) => o.type === g.type);
        expect(mine).toHaveLength(g.count);
        expect(Math.abs(mine[0]!.i - g.delay * 60)).toBeLessThanOrEqual(1);
        mine.forEach((m, i) => expect(m.lane).toBe(g.lanes[i % g.lanes.length]));
      }
    }
  });

  it('data integrity: valid types, counts and intervals; hpScale only on veterans (15-19) and the wave-20 leviathans', () => {
    for (const def of WAVES) for (const g of def.groups) {
      expect(ENEMY_TYPES).toContain(g.type);
      expect(g.count).toBeGreaterThan(0);
      expect(g.interval).toBeGreaterThanOrEqual(0);
      expect(g.delay).toBeGreaterThanOrEqual(0);
    }
    WAVES.forEach((d, i) => {
      const w = i + 1;
      for (const g of d.groups) {
        if (g.type === 'leviathan') expect(g.hpScale).toBe(w === 20 ? (g.lanes[0] === 'A' ? ELDER_HP_SCALE : YOUNG_HP_SCALE) : undefined);
        else expect(g.hpScale).toBe(w >= 15 && w <= 19 ? VETERAN_HP_SCALE : undefined);
      }
    });
    expect(WAVES.map(isBossWave).flatMap((b, i) => (b ? [i + 1] : []))).toEqual([10, 20]);
  });

  it('next-wave timer starts at the last spawn, lasts NEXT_WAVE_TIMER, and starts the next wave with enemies alive', () => {
    const s = playing();
    s.config.god = true;
    let spawned = 0;
    while (s.countdown < 0) spawned += ofType(stepN(s, 1), 'spawn').length;
    expect(spawned).toBe(WAVES[0]!.groups[0]!.count);
    expect(s.countdown).toBe(NEXT_WAVE_TIMER);
    stepN(s, NEXT_WAVE_TIMER * 60 - 2);
    expect(s.wave).toBe(1);
    // keep at least one wave-1 enemy alive across the boundary
    spawnEnemy(s, 'walker', 'A', 1);
    stepN(s, 3);
    expect(s.wave).toBe(2);
    expect(s.enemies.length).toBeGreaterThan(0);
  });

  it('storm flag follows the wave definition and shortens ranges', () => {
    const s = createGame({ seed: 1, startWave: 7 });
    startGame(s);
    const t = originTurret(s, 'pulse');
    callNextWave(s);
    expect(s.storm).toBe(true);
    expect(effectiveRange(s, t)).toBeCloseTo(turretStats(t).range * STORM_RANGE_MULT);
    startNextWave(s);
    expect(s.storm).toBe(false);
  });

  it('defers spawns at the enemy cap and delivers them later', () => {
    const s = createGame({ seed: 1 });
    startGame(s);
    startNextWave(s);
    for (let i = 0; i < ENEMY_CAP; i++) simSpawn(s, 'scuttler', 'A', 0);
    const count = WAVES[0]!.groups[0]!.count;
    for (let i = 0; i < 60 * 60; i++) updateSpawners(s, 1 / 60);
    expect(s.enemies).toHaveLength(ENEMY_CAP);
    expect(s.spawners[0]!.spawned).toBe(0);
    expect(s.countdown).toBeLessThan(0);
    s.enemies.length = ENEMY_CAP - 3;
    updateSpawners(s, 1 / 60);
    expect(s.enemies.length).toBeLessThanOrEqual(ENEMY_CAP);
    expect(s.spawners[0]!.spawned).toBeGreaterThan(0);
    for (let i = 0; i < 60 * 60 && s.spawners.length; i++) {
      updateSpawners(s, 1 / 60);
      if (s.enemies.length >= ENEMY_CAP) s.enemies.length = ENEMY_CAP - 1;
    }
    expect(s.spawners).toHaveLength(0);
    expect(s.stats.spawned).toBe(ENEMY_CAP + count);
  });

  it('on overlap the storm flag follows the newest wave', () => {
    const s = createGame({ seed: 1, startWave: 7 });
    startGame(s);
    callNextWave(s); // wave 7, storm
    stepN(s, 120);
    expect(s.storm).toBe(true);
    expect(s.enemies.length).toBeGreaterThan(0);
    startNextWave(s); // wave 8 while wave-7 enemies are alive
    expect(s.storm).toBe(false);
  });
});

describe('victory and endless', () => {
  it('no next-wave timer after the final wave; clearing it wins once', () => {
    const s = createGame({ seed: 1, startWave: FINAL_WAVE, god: true });
    startGame(s);
    callNextWave(s);
    for (let i = 0; i < 60 * 120 && s.spawners.length; i++) updateSpawners(s, 1 / 60);
    expect(s.countdown).toBeLessThan(0);
    expect(callNextWave(s)).toEqual({ ok: false, reason: 'phase' });
    for (const e of s.enemies) { e.hp = 0; e.burrowed = false; }
    s.events.length = 0;
    const ev = stepN(s, 5);
    expect(s.phase).toBe('won');
    expect(ofType(ev, 'gameOver')).toEqual([{ t: 'gameOver', won: true }]);
    expect(ofType(ev, 'waveClear')).toEqual([{ t: 'waveClear', wave: FINAL_WAVE, bonus: clearBonus(FINAL_WAVE) }]);
    expect(continueEndless(s)).toEqual({ ok: true });
    expect(s.phase).toBe('playing');
    expect(s.endless).toBe(true);
    const w = ofType(stepN(s, NEXT_WAVE_TIMER * 60 + 2), 'waveStart');
    expect(w.map((e) => e.wave)).toEqual([FINAL_WAVE + 1]);
    expect(continueEndless(s)).toEqual({ ok: false, reason: 'phase' });
  });

  it('endless: within budget, valid counts/lanes, bosses every 5th and storms every 6th wave', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (let w = FINAL_WAVE + 1; w <= FINAL_WAVE + 20; w++) {
        const def = generateEndlessWave(seed, w);
        const normal = def.groups.filter((g) => !ENEMIES[g.type].boss);
        const total = normal.reduce((a, g) => a + g.count * ENEMIES[g.type].bounty, 0);
        expect(total).toBeGreaterThanOrEqual(budget(w) * 0.85);
        expect(total).toBeLessThanOrEqual(budget(w) * 1.15);
        for (const g of normal) {
          expect(g.count).toBeGreaterThanOrEqual(1);
          expect(g.count).toBeLessThanOrEqual(ENDLESS.maxCount);
          expect(g.interval).toBeGreaterThanOrEqual(ENDLESS.intervalMin);
          expect(g.interval).toBeLessThanOrEqual(ENDLESS.intervalMax);
          for (const l of g.lanes) expect(ENEMIES[g.type].flying ? ['N', 'S'] : ['A', 'B']).toContain(l);
        }
        const bossLanes = def.groups.filter((g) => ENEMIES[g.type].boss).flatMap((g) => g.lanes);
        expect(bossLanes.sort()).toEqual(w % ENDLESS.bossEvery === 0 ? ['A', 'B'] : []);
        expect(def.storm).toBe(w % ENDLESS.stormEvery === 0);
      }
    }
  });

  it('endless is a pure function of (seed, wave) and does not consume game randomness', () => {
    const a = structuredClone(generateEndlessWave(11, 33));
    // flush the cache so the wave is really regenerated
    for (let i = 0; i < 300; i++) generateEndlessWave(999, 100 + i);
    expect(generateEndlessWave(11, 33)).toEqual(a);
    expect(generateEndlessWave(12, 33)).not.toEqual(a);
    expect(getWaveDef(11, 33)).toEqual(a);
    const s = createGame({ seed: 11 });
    const rng = s.rngState;
    getWaveDef(11, 55);
    expect(s.rngState).toBe(rng);
  });
});
