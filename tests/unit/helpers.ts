import { FIXED_DT } from '../../src/sim/constants';
import { step } from '../../src/sim/step';
import { createBot, botTick, type BotOptions } from '../../src/sim/bot';
import { createGame } from '../../src/sim/state';
import type { Branch, Enemy, EnemyType, GameConfig, GameState, LaneId, Turret, TurretType } from '../../src/sim/types';
import { ENEMIES } from '../../src/sim/data/enemies';
import { TURRETS } from '../../src/sim/data/turrets';
import { spawnEnemy as simSpawn, updateEnemyPosition } from '../../src/sim/enemies';
import { drainEvents, type GameEvent } from '../../src/sim/events';
import { getMap } from '../../src/sim/map';
import type { Path } from '../../src/sim/path';
import { updateProjectiles } from '../../src/sim/projectiles';
import { applyAuras, updateTurrets } from '../../src/sim/turrets';

/** The Scar, compiled (what phase-1 tests knew as data/map.ts). */
export const SCAR = getMap('scar');
/** The Scar's lane paths (phase-1 `LANES`). */
export const LANES = SCAR.paths as Record<LaneId, Path>;

export function run(s: GameState, seconds: number, each?: (s: GameState) => void): void {
  const n = Math.floor(seconds * 60 + 1e-6);
  for (let i = 0; i < n; i++) {
    each?.(s);
    step(s, FIXED_DT);
    s.events.length = 0;
  }
}

export function runBot(config: GameConfig, maxSeconds = 3600, opts?: BotOptions): GameState {
  const s = createGame(config);
  const bot = createBot(opts);
  const n = Math.floor(maxSeconds * 60);
  for (let i = 0; i < n; i++) {
    botTick(bot, s);
    step(s, FIXED_DT);
    s.events.length = 0;
    if (s.phase === 'won' || s.phase === 'lost') break;
  }
  return s;
}

// ---- mechanic fixtures -----------------------------------------------------

/** A game in the 'playing' phase with no timer and no spawners: nothing happens unless a test adds it. */
export function arena(seed = 1): GameState {
  const s = createGame({ seed, startMoney: 100_000 });
  s.phase = 'playing';
  s.wave = 1;
  s.countdown = -1;
  return s;
}

/** Spawn an enemy at arc length `dist`, with no lateral offset; `over` patches any field. */
export function spawnEnemy(s: GameState, type: EnemyType, lane: LaneId, dist = 0, over: Partial<Enemy> = {}): Enemy {
  const e = simSpawn(s, type, lane, 1);
  e.offset = 0;
  e.dist = dist;
  updateEnemyPosition(s, e);
  Object.assign(e, over);
  return e;
}

/** An effectively unkillable, motionless enemy placed at an arbitrary point (only valid if movement is not run). */
export function dummy(s: GameState, x: number, z: number, type: EnemyType = 'raider', over: Partial<Enemy> = {}): Enemy {
  const air = ENEMIES[type].flying;
  return spawnEnemy(s, type, air ? 'N' : 'A', 0, { x, z, hp: 1e12, maxHp: 1e12, burrowed: false, stunT: 1e9, ...over });
}

/** Place a turret directly (no money), optionally overriding its position. */
export function addTurret(
  s: GameState, padId: number, type: TurretType, level: 1 | 2 | 3 | 4 = 1, branch: Branch | null = null,
  over: Partial<Turret> = {},
): Turret {
  const pad = s.pads[padId]!;
  const t: Turret = {
    id: s.nextId++, padId, type, level, branch, mode: TURRETS[type].defaultMode,
    cooldown: 0, stunT: 0, spent: 0, targetId: -1, rampHits: 0, rampTarget: -1, spin: 0, idleT: 0, pulseT: 0,
    aim: 0, x: pad.x, z: pad.z, ...over,
  };
  s.turrets.push(t);
  pad.turretId = t.id;
  return t;
}

/** Turret at the origin, on pad 0. */
export function originTurret(
  s: GameState, type: TurretType, level: 1 | 2 | 3 | 4 = 1, branch: Branch | null = null, over: Partial<Turret> = {},
): Turret {
  return addTurret(s, 0, type, level, branch, { x: 0, z: 0, ...over });
}

/** Auras, turrets and projectiles only (no movement, no deaths). Returns the events produced. */
export function combat(s: GameState, steps: number): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < steps; i++) {
    applyAuras(s, FIXED_DT);
    updateTurrets(s, FIXED_DT);
    updateProjectiles(s, FIXED_DT);
    out.push(...drainEvents(s));
  }
  return out;
}

/** Full sim steps, collecting events. */
export function stepN(s: GameState, steps: number): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < steps; i++) {
    step(s, FIXED_DT);
    out.push(...drainEvents(s));
  }
  return out;
}

export function ofType<T extends GameEvent['t']>(ev: GameEvent[], t: T): Extract<GameEvent, { t: T }>[] {
  return ev.filter((e) => e.t === t) as Extract<GameEvent, { t: T }>[];
}
