// P3-C: Splitter, Jammer, Burrower, Bulwark — hooks with fixtures, targeting priority, determinism, presentation
// registries and the wave preview glyphs.
import { describe, expect, it } from 'vitest';
import { ENEMIES, ENEMY_TYPES, endlessWeights } from '../../src/sim/data/enemies';
import { BULWARK_WALL } from '../../src/sim/data/enemies/bulwark';
import { BURROWER_SURFACE } from '../../src/sim/data/enemies/burrower';
import { JAMMER_AURA } from '../../src/sim/data/enemies/jammer';
import { SPLITTER_CHILDREN } from '../../src/sim/data/enemies/splitter';
import { applyDamage, applySplash } from '../../src/sim/damage';
import { moveEnemies } from '../../src/sim/enemies';
import { laneOf } from '../../src/sim/map';
import { directionAt, normalAt, pointAt } from '../../src/sim/path';
import { createGame } from '../../src/sim/state';
import { processDeaths, step } from '../../src/sim/step';
import { findTarget, isTargetable } from '../../src/sim/targeting';
import { effectiveRange, turretStats } from '../../src/sim/turrets';
import { generateEndlessWave } from '../../src/sim/waves';
import { FIXED_DT } from '../../src/sim/constants';
import { createBot, botTick } from '../../src/sim/bot';
import { ENEMY_FX } from '../../src/fx/kinds';
import { ENEMY_SFX } from '../../src/audio/kinds';
import { ENEMY_MODELS } from '../../src/render/models/enemies';
import { ENEMY_ICON } from '../../src/ui/icons';
import type { EnemyType, GameState, Turret } from '../../src/sim/types';
import { addTurret, arena, ofType, spawnEnemy } from './helpers';

const P3C: EnemyType[] = ['splitter', 'jammer', 'burrower', 'bulwark'];

/** Point `ahead` units further along lane A than arc length d, pushed `side` units along the lane normal. */
function laneSpot(s: GameState, d: number, ahead: number, side = 0): { x: number; z: number } {
  const lane = laneOf(s, 'A');
  const p = pointAt(lane, d, { x: 0, z: 0 });
  const f = directionAt(lane, d, { x: 0, z: 0 });
  const n = normalAt(lane, d, { x: 0, z: 0 });
  return { x: p.x + f.x * ahead + n.x * side, z: p.z + f.z * ahead + n.z * side };
}

function turretAt(s: GameState, x: number, z: number): Turret {
  return addTurret(s, 0, 'pulse', 1, null, { x, z });
}

describe('P3-C data', () => {
  it('the four are available, in the endless pool, with distinct names', () => {
    for (const t of P3C) {
      expect(ENEMIES[t].available).toBe(true);
      expect(ENEMY_TYPES).toContain(t);
      expect(endlessWeights().some(([x, w]) => x === t && w > 0)).toBe(true);
    }
    expect(ENEMIES.burrower.spawnBurrowed).toBe(true);
    expect(ENEMIES.burrower.burrowSpeed).toBeGreaterThan(0);
    expect(JAMMER_AURA.mult).toBeLessThan(1);
    expect(ENEMIES.colossus.endlessWeight).toBeUndefined(); // P3-E boss: wave tables only, never rolled
  });

  it('every one has a model, fx, sound and glyph', () => {
    for (const t of P3C) {
      expect(ENEMY_MODELS[t as keyof typeof ENEMY_MODELS]).toBeDefined();
      expect(ENEMY_FX[t]?.onDeath).toBeTypeOf('function');
      expect(ENEMY_SFX[t]?.death).toBeTypeOf('function');
      expect(ENEMY_ICON[t]).toMatch(/^<svg/);
    }
    expect(ENEMY_FX.splitter?.onEvent).toBeTypeOf('function');
    expect(ENEMY_FX.burrower?.onEvent).toBeTypeOf('function');
    expect(ENEMY_FX.bulwark?.onEvent).toBeTypeOf('function');
    expect(ENEMY_SFX.splitter?.onEvent).toBeTypeOf('function');
    expect(ENEMY_SFX.burrower?.onEvent).toBeTypeOf('function');
    expect(ENEMY_SFX.bulwark?.onEvent).toBeTypeOf('function');
  });
});

describe('Splitter', () => {
  it('bursts into four scuttlers where it died; the children keep the wave open', () => {
    const s = arena();
    const e = spawnEnemy(s, 'splitter', 'A', 30);
    e.wave = 1;
    const before = s.waveRemaining[1]!;
    e.hp = 0;
    processDeaths(s);
    const kids = s.enemies.filter((x) => x.type === 'scuttler');
    expect(kids).toHaveLength(SPLITTER_CHILDREN);
    expect(SPLITTER_CHILDREN).toBe(4);
    for (const k of kids) {
      expect(k.wave).toBe(1);
      expect(k.lane).toBe('A');
      expect(Math.abs(k.dist - 30)).toBeLessThan(2);
    }
    expect(s.enemies.some((x) => x.type === 'splitter')).toBe(false);
    expect(s.waveRemaining[1]).toBe(before - 1 + SPLITTER_CHILDREN);
    const split = ofType(s.events, 'split');
    expect(split).toEqual([{ t: 'split', id: e.id, x: e.x, z: e.z, n: 4 }]);
    // the death event comes before the split (fx order: pop, then the burst)
    const iDeath = s.events.findIndex((x) => x.t === 'death');
    const iSplit = s.events.findIndex((x) => x.t === 'split');
    expect(iDeath).toBeLessThan(iSplit);
  });

  it('children near the lane ends are clamped onto the lane', () => {
    const s = arena();
    const e = spawnEnemy(s, 'splitter', 'A', 0);
    e.hp = 0;
    processDeaths(s);
    const len = laneOf(s, 'A').length;
    for (const k of s.enemies) expect(k.dist).toBeGreaterThanOrEqual(0);
    const f = spawnEnemy(s, 'splitter', 'A', len - 0.05);
    f.hp = 0;
    processDeaths(s);
    for (const k of s.enemies) expect(k.dist).toBeLessThan(len);
  });

  it('the wave clears only after the children die', () => {
    const s = arena();
    s.waveRemaining = { 1: 0 };
    const e = spawnEnemy(s, 'splitter', 'A', 20);
    e.wave = 1;
    s.waveRemaining[1] = 1;
    e.hp = 0;
    step(s, FIXED_DT);
    expect(s.waveRemaining[1]).toBe(SPLITTER_CHILDREN);
    expect(s.stats.wavesCleared).toBe(0);
    for (const k of s.enemies) k.hp = 0;
    step(s, FIXED_DT);
    expect(s.waveRemaining[1] ?? 0).toBe(0);
  });
});

describe('Jammer', () => {
  it('cuts effectiveRange only for turrets inside its radius', () => {
    const s = arena();
    const j = spawnEnemy(s, 'jammer', 'A', 40);
    const near = turretAt(s, j.x + JAMMER_AURA.radius - 0.5, j.z);
    const far = addTurret(s, 1, 'pulse', 1, null, { x: j.x + JAMMER_AURA.radius + 0.5, z: j.z });
    const base = turretStats(near).range * s.mods.turretRangeMult;
    expect(effectiveRange(s, near)).toBeCloseTo(base * JAMMER_AURA.mult, 9);
    expect(effectiveRange(s, far)).toBeCloseTo(base, 9);
    j.hp = 0; // a dead jammer projects nothing
    expect(effectiveRange(s, near)).toBeCloseTo(base, 9);
  });

  it('wins near-ties under first and strongest; an exact id tie-break otherwise', () => {
    const s = arena();
    const j = spawnEnemy(s, 'jammer', 'A', 40);
    const r = spawnEnemy(s, 'raider', 'A', 41); // one step closer to the core
    const t = turretAt(s, j.x + 2, j.z + 2);
    t.mode = 'first';
    expect(findTarget(s, t, turretStats(t), 30)!.id).toBe(j.id);
    r.dist = 50; // far ahead: no longer a tie
    r.x = j.x; r.z = j.z;
    expect(findTarget(s, t, turretStats(t), 30)!.id).toBe(r.id);
    // strongest: jammer HP within 25% of the leader
    t.mode = 'strongest';
    r.hp = j.hp * 1.1;
    expect(findTarget(s, t, turretStats(t), 30)!.id).toBe(j.id);
    r.hp = j.hp * 2;
    expect(findTarget(s, t, turretStats(t), 30)!.id).toBe(r.id);
    // other modes ignore the jammer rule
    t.mode = 'weakest';
    r.hp = j.hp * 1.01;
    expect(findTarget(s, t, turretStats(t), 30)!.id).toBe(j.id);
    r.hp = j.hp * 0.99;
    expect(findTarget(s, t, turretStats(t), 30)!.id).toBe(r.id);
  });
});

describe('Burrower', () => {
  it('is untargetable and immune until a third of its lane, then surfaces once', () => {
    const s = arena();
    const b = spawnEnemy(s, 'burrower', 'A', 0, { burrowed: true });
    const len = laneOf(s, 'A').length;
    expect(isTargetable(b)).toBe(false);
    expect(applyDamage(s, b, 100, { src: 'pulse', turretId: -1 })).toBe(0);
    const t = turretAt(s, b.x, b.z);
    let surfaced = 0;
    let steps = 0;
    while (b.burrowed && steps++ < 10_000) {
      expect(findTarget(s, t, turretStats(t), 1e6)).toBeNull();
      moveEnemies(s, FIXED_DT);
      t.x = b.x; t.z = b.z;
    }
    surfaced = ofType(s.events, 'surface').length;
    expect(b.burrowed).toBe(false);
    expect(b.dist).toBeGreaterThanOrEqual(len * BURROWER_SURFACE);
    expect(b.dist).toBeLessThan(len * BURROWER_SURFACE + 0.2);
    expect(surfaced).toBe(1);
    expect(ofType(s.events, 'surface')[0]).toMatchObject({ id: b.id, type: 'burrower' });
    expect(findTarget(s, t, turretStats(t), 1e6)!.id).toBe(b.id);
    moveEnemies(s, FIXED_DT);
    expect(ofType(s.events, 'surface')).toHaveLength(1);
    expect(applyDamage(s, b, 100, { src: 'pulse', turretId: -1 })).toBeGreaterThan(0);
  });

  it('tunnels at burrowSpeed, then walks at its speed', () => {
    const s = arena();
    const b = spawnEnemy(s, 'burrower', 'A', 0, { burrowed: true });
    moveEnemies(s, 1);
    expect(b.dist).toBeCloseTo(ENEMIES.burrower.burrowSpeed!, 6);
    b.dist = laneOf(s, 'A').length * 0.5;
    moveEnemies(s, FIXED_DT); // surfaces
    const d0 = b.dist;
    moveEnemies(s, 1);
    expect(b.dist - d0).toBeCloseTo(ENEMIES.burrower.speed, 6);
  });
});

describe('Bulwark', () => {
  function wallScene(): { s: GameState; w: ReturnType<typeof spawnEnemy>; back: ReturnType<typeof spawnEnemy>; front: ReturnType<typeof spawnEnemy> } {
    const s = arena();
    const w = spawnEnemy(s, 'bulwark', 'A', 40);
    const back = spawnEnemy(s, 'raider', 'A', 35, { hp: 1e6, maxHp: 1e6 });
    const front = spawnEnemy(s, 'raider', 'A', 45, { hp: 1e6, maxHp: 1e6 });
    s.events.length = 0;
    return { s, w, back, front };
  }

  it('spawns with a wall worth a fraction of its max HP', () => {
    const { w } = wallScene();
    expect(w.data!.wall).toBeCloseTo(w.maxHp * BULWARK_WALL.hpFrac, 9);
    expect(w.data!.wallMax).toBe(w.data!.wall);
  });

  it('absorbs frontal direct hits on enemies behind it, not on those in front', () => {
    const { s, w, back, front } = wallScene();
    const ahead = laneSpot(s, 40, 12);
    const t = turretAt(s, ahead.x, ahead.z);
    const wall0 = w.data!.wall!;
    expect(applyDamage(s, back, 50, { src: 'pulse', turretId: t.id })).toBe(0);
    expect(back.hp).toBe(1e6);
    expect(w.data!.wall).toBeCloseTo(wall0 - 50, 9);
    expect(ofType(s.events, 'wallHit')).toEqual([{ t: 'wallHit', id: w.id, x: w.x, z: w.z, dmg: 50, wallHp: wall0 - 50 }]);
    expect(applyDamage(s, front, 50, { src: 'pulse', turretId: t.id })).toBeGreaterThan(0);
    expect(w.data!.wall).toBeCloseTo(wall0 - 50, 9);
    // the bulwark itself is not covered by its own wall
    expect(applyDamage(s, w, 50, { src: 'pulse', turretId: t.id })).toBeGreaterThan(0);
  });

  it('does not reach past its depth, across lanes or into the air', () => {
    const { s, w } = wallScene();
    const ahead = laneSpot(s, 40, 12);
    const t = turretAt(s, ahead.x, ahead.z);
    const deep = spawnEnemy(s, 'raider', 'A', 40 - BULWARK_WALL.depth - 1, { hp: 1e6, maxHp: 1e6 });
    const other = spawnEnemy(s, 'raider', 'B', 35, { hp: 1e6, maxHp: 1e6 });
    const air = spawnEnemy(s, 'flitwing', 'N', 0, { hp: 1e6, maxHp: 1e6 });
    const wall0 = w.data!.wall!;
    expect(applyDamage(s, deep, 50, { src: 'pulse', turretId: t.id })).toBeGreaterThan(0);
    expect(applyDamage(s, other, 50, { src: 'pulse', turretId: t.id })).toBeGreaterThan(0);
    expect(applyDamage(s, air, 50, { src: 'flak', turretId: t.id })).toBeGreaterThan(0);
    expect(w.data!.wall).toBe(wall0);
  });

  it('splash and flank shots go around the wall', () => {
    const { s, w, back } = wallScene();
    const wall0 = w.data!.wall!;
    const ahead = laneSpot(s, 40, 12);
    const t = turretAt(s, ahead.x, ahead.z);
    expect(applyDamage(s, back, 50, { src: 'mortar', turretId: t.id, splash: true })).toBeGreaterThan(0);
    applySplash(s, back.x, back.z, 2, 50, { src: 'mortar', turretId: t.id, hitAir: false, hitGround: true });
    expect(back.hp).toBeLessThan(1e6 - 50);
    const side = laneSpot(s, 40, 0, 10);
    const flank = addTurret(s, 1, 'pulse', 1, null, side);
    expect(applyDamage(s, back, 50, { src: 'pulse', turretId: flank.id })).toBeGreaterThan(0);
    const rear = laneSpot(s, 40, -14);
    const behind = addTurret(s, 2, 'pulse', 1, null, rear);
    expect(applyDamage(s, back, 50, { src: 'pulse', turretId: behind.id })).toBeGreaterThan(0);
    expect(w.data!.wall).toBe(wall0);
  });

  it('breaks: the overflow of the breaking hit gets through, then nothing is absorbed', () => {
    const { s, w, back } = wallScene();
    const ahead = laneSpot(s, 40, 12);
    const t = turretAt(s, ahead.x, ahead.z);
    const wall0 = w.data!.wall!;
    const dealt = applyDamage(s, back, wall0 + 100, { src: 'lance', turretId: t.id });
    expect(w.data!.wall).toBe(0);
    expect(dealt).toBeCloseTo(100, 6); // raider armor 0
    const hits = ofType(s.events, 'wallHit');
    expect(hits.at(-1)!.wallHp).toBe(0);
    s.events.length = 0;
    expect(applyDamage(s, back, 50, { src: 'pulse', turretId: t.id })).toBe(50);
    expect(ofType(s.events, 'wallHit')).toHaveLength(0);
  });

  it('a dead bulwark shields nothing', () => {
    const { s, w, back } = wallScene();
    const ahead = laneSpot(s, 40, 12);
    const t = turretAt(s, ahead.x, ahead.z);
    w.hp = 0;
    expect(applyDamage(s, back, 50, { src: 'pulse', turretId: t.id })).toBe(50);
  });
});

describe('P3-C endless + determinism', () => {
  it('endless waves roll the new enemies', () => {
    const seen = new Set<EnemyType>();
    for (let seed = 1; seed <= 40; seed++) {
      for (let w = 21; w <= 30; w++) for (const g of generateEndlessWave(seed, w, 'scar').groups) seen.add(g.type);
    }
    for (const t of P3C) expect(seen.has(t)).toBe(true);
  });

  function endlessRun(seed: number): GameState {
    const s = createGame({ seed, startWave: 21, god: true });
    const bot = createBot();
    for (let i = 0; i < 60 * 150; i++) {
      botTick(bot, s);
      step(s, FIXED_DT);
      s.events.length = 0;
    }
    return s;
  }

  it('an endless run with the new enemies is bit-identical across runs', () => {
    const a = endlessRun(7);
    const b = endlessRun(7);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.stats.kills).toBeGreaterThan(0);
  });
});
