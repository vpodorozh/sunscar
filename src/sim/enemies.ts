// Enemy spawning, statuses, shield regen, movement and leaks.
import { AIR_OFFSET, BOSS_SLOW_FACTOR, GROUND_OFFSET, SHIELD_REGEN_DELAY, SHIELD_REGEN_RATE } from './constants';
import { ENEMIES, hpMult } from './data/enemies';
import { emit } from './events';
import { ENEMY_HOOKS } from './kinds/enemies';
import { laneOf } from './map';
import { normalAt, pointAt } from './path';
import { randRange } from './rng';
import { WAVE_LEAKED, logWave } from './waveLog';
import type { Enemy, EnemyType, GameState, LaneId, Vec2 } from './types';

const tmpP: Vec2 = { x: 0, z: 0 };
const tmpN: Vec2 = { x: 0, z: 0 };

export function updateEnemyPosition(s: GameState, e: Enemy): void {
  const lane = laneOf(s, e.lane);
  pointAt(lane, e.dist, tmpP);
  normalAt(lane, e.dist, tmpN);
  e.x = tmpP.x + tmpN.x * e.offset;
  e.z = tmpP.z + tmpN.z * e.offset;
}

/** Create an enemy at the start of its lane (or `dist` along it). Counts it in waveRemaining and stats. */
export function spawnEnemy(s: GameState, type: EnemyType, lane: LaneId, wave: number, hpScale = 1, dist = 0): Enemy {
  const def = ENEMIES[type];
  const bm = def.boss ? s.mods.bossHpMult : 1; // mods: bossHpMult (P3-F Skirmish)
  const m = hpMult(wave) * hpScale * s.mods.enemyHpMult * bm; // mods: enemyHpMult (HP stays fractional, no rounding)
  const off = def.boss ? 0 : def.flying ? AIR_OFFSET : GROUND_OFFSET;
  const e: Enemy = {
    id: s.nextId++, type, wave, lane,
    dist, offset: off > 0 ? randRange(s, -off, off) : 0, x: 0, z: 0,
    hp: def.hp * m, maxHp: def.hp * m, shield: def.shield * m, maxShield: def.shield * m,
    slow: 0, stunT: 0, resonance: false, sinceHit: 0,
    burrowed: def.spawnBurrowed === true, cycleT: 0,
    lastHitBy: -1, killSrc: '', overkill: false, overloadMark: false,
  };
  updateEnemyPosition(s, e);
  s.enemies.push(e);
  s.waveRemaining[wave] = (s.waveRemaining[wave] ?? 0) + 1;
  s.stats.spawned++;
  emit(s, { t: 'spawn', id: e.id, type, lane });
  ENEMY_HOOKS[type].onSpawn?.(s, e); // P3-0 hook
  return e;
}

/** Armor used by the damage formula: table armor, plus RunMods.enemyArmorAdd for ground non-boss enemies. */
export function enemyArmor(s: GameState, e: Enemy): number {
  const def = ENEMIES[e.type];
  return def.flying || def.boss ? def.armor : def.armor + s.mods.enemyArmorAdd; // mods: enemyArmorAdd
}

/** Current movement speed including burrow state (def.burrowSpeed), slow and stun. */
export function enemySpeed(e: Enemy): number {
  const def = ENEMIES[e.type];
  if (e.burrowed) return def.burrowSpeed ?? def.speed;
  if (e.stunT > 0) return 0;
  const slow = def.boss ? e.slow * BOSS_SLOW_FACTOR : e.slow;
  return def.speed * (1 - slow);
}

/** Step 5: statuses, shield regen, movement, leaks. */
export function moveEnemies(s: GameState, dt: number): void {
  const list = s.enemies;
  const f = s.mech?.fork; // mech: MAPS2 fork rerouting (shared lane prefix, so the position does not jump)
  for (let i = list.length - 1; i >= 0; i--) {
    const e = list[i]!;
    if (e.hp <= 0) continue; // dead, handled in the deaths phase
    const v = enemySpeed(e);
    if (e.stunT > 0) e.stunT = Math.max(0, e.stunT - dt);
    e.sinceHit += dt;
    if (e.maxShield > 0 && e.shield < e.maxShield && e.sinceHit >= SHIELD_REGEN_DELAY) {
      e.shield = Math.min(e.maxShield, e.shield + e.maxShield * SHIELD_REGEN_RATE * dt);
    }
    const prev = e.dist;
    e.dist += v * dt;
    if (f && f.to !== null && prev < f.d && e.dist >= f.d && e.lane !== f.to && !ENEMIES[e.type].flying) e.lane = f.to; // mech:
    const len = laneOf(s, e.lane).length;
    if (e.dist >= len) {
      e.dist = len;
      updateEnemyPosition(s, e);
      leakEnemy(s, i);
      continue;
    }
    updateEnemyPosition(s, e);
    ENEMY_HOOKS[e.type].onStep?.(s, e, dt); // P3-0 hook
  }
}

function leakEnemy(s: GameState, index: number): void {
  const e = s.enemies[index]!;
  const def = ENEMIES[e.type];
  let dmg = def.leak;
  const f = s.fort; // fort: plating absorbs non-boss leaks before the Core (FORTRESS §4.4)
  if (f && f.plating > 0 && !def.boss) {
    const a = Math.min(f.plating, dmg);
    f.plating -= a;
    dmg -= a;
    emit(s, { t: 'fort', k: 'plate', a, b: f.plating, x: e.x, z: e.z });
  }
  if (!s.config.god) s.coreHp = Math.max(0, s.coreHp - dmg);
  s.stats.leaks++;
  s.waveRemaining[e.wave] = (s.waveRemaining[e.wave] ?? 1) - 1;
  logWave(s, e.wave, WAVE_LEAKED);
  emit(s, { t: 'leak', id: e.id, type: e.type, dmg, coreHp: s.coreHp });
  removeEnemyAt(s, index);
}

export function removeEnemyAt(s: GameState, index: number): void {
  const list = s.enemies;
  const last = list.pop()!;
  if (index < list.length) list[index] = last;
}

export function findEnemy(s: GameState, id: number): Enemy | undefined {
  const list = s.enemies;
  for (let i = 0; i < list.length; i++) if (list[i]!.id === id) return list[i];
  return undefined;
}

export function aliveCount(s: GameState): number {
  let n = 0;
  for (const e of s.enemies) if (e.hp > 0) n++;
  return n;
}
