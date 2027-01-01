// Deterministic greedy autoplayer (balance tests, ?autoplay). PLAN M2 task 9, revised in M5 (docs/BALANCE.md).
import { CANNON_FLIGHT_TIME, CANNON_LEVELS, ORBITAL } from './data/abilities';
import { ENEMIES } from './data/enemies';
import { LANES } from './data/map';
import { TURRETS } from './data/turrets';
import {
  callNextWave, castOrbital, castOvercharge, chooseBranch, fireCannon, placeTurret, startGame, upgradeCannon, upgradeTurret,
} from './commands';
import { branchCost, upgradeCost } from './economy';
import { dist2 } from './math';
import { isTargetable } from './targeting';
import { predictPosition } from './turrets';
import { getWaveDef, isBossWave } from './waves';
import type { Branch, Enemy, GameState, Turret, TurretType } from './types';

export const BOT_INTERVAL = 0.5;
/** Overcharge triggers: a surfaced boss past this fraction of its lane, or any enemy past the panic fraction. */
export const BOT_OVERCHARGE_BOSS_FRAC = 0.6;
export const BOT_OVERCHARGE_PANIC_FRAC = 0.85;

export const BOT_BUILD_ORDER: [number, TurretType][] = [
  [17, 'pulse'], [15, 'pulse'], [14, 'mortar'], [16, 'pulse'], [7, 'arc'], [13, 'stasis'],
  [20, 'flak'], [3, 'mortar'], [10, 'pulse'], [19, 'flak'], [21, 'lance'], [6, 'arc'],
  [2, 'pulse'], [11, 'mortar'], [18, 'lance'], [4, 'flak'], [9, 'stasis'], [1, 'pulse'],
  [8, 'pulse'], [0, 'mortar'], [12, 'flak'], [5, 'arc'],
];

export interface BotOptions {
  upgrades?: boolean; // default true (turrets and the Bastion Cannon)
  build?: boolean; // default true
  branch?: Branch; // default 'A'
  orbital?: boolean; // default true
  cannon?: boolean; // default true
  overcharge?: boolean; // default true
  callEarly?: boolean; // default true (never while a boss is alive, never into a boss wave)
}

export interface Bot { nextAt: number; opts: Required<BotOptions> }

export function createBot(opts: BotOptions = {}): Bot {
  return {
    nextAt: 0,
    opts: { upgrades: true, build: true, branch: 'A', orbital: true, cannon: true, overcharge: true, callEarly: true, ...opts },
  };
}

function nextUpgradeCost(t: Turret, branch: Branch): number | null {
  if (t.level === 4) return null;
  return upgradeCost(t) ?? branchCost(t, branch);
}

function isBoss(e: Enemy): boolean {
  return ENEMIES[e.type].boss;
}

function frac(e: Enemy): number {
  return e.dist / LANES[e.lane].length;
}

/** Densest enemy cluster centre (enemy with most neighbours within the orbital radius). */
export function densestCluster(s: GameState): { x: number; z: number; n: number } | null {
  const r2 = ORBITAL.radius * ORBITAL.radius;
  let best: { x: number; z: number; n: number } | null = null;
  const list = s.enemies;
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    if (!isTargetable(a)) continue;
    let n = 0;
    for (let j = 0; j < list.length; j++) {
      const b = list[j]!;
      if (isTargetable(b) && dist2(a.x, a.z, b.x, b.z) <= r2) n++;
    }
    if (!best || n > best.n) best = { x: a.x, z: a.z, n };
  }
  return best;
}

/** Cannon target: a surfaced boss if any (lowest id), else the enemy with the least distance left to the gate. */
export function cannonTarget(s: GameState): Enemy | null {
  let best: Enemy | null = null;
  let bestK = Infinity;
  for (const e of s.enemies) {
    if (!isTargetable(e)) continue;
    const k = isBoss(e) ? -1 : LANES[e.lane].length - e.dist;
    if (k < bestK || (k === bestK && best && e.id < best.id)) { best = e; bestK = k; }
  }
  return best;
}

/** Call every frame/step; acts at most once per BOT_INTERVAL of sim time. */
export function botTick(bot: Bot, s: GameState): void {
  if (s.phase === 'menu') { startGame(s); bot.nextAt = s.time; }
  if (s.phase !== 'countdown' && s.phase !== 'playing') return;
  if (s.time + 1e-9 < bot.nextAt) return;
  bot.nextAt = s.time + BOT_INTERVAL;
  const o = bot.opts;

  let alive = 0;
  let bossAlive = false;
  let bossInReach = false;
  let panic = false;
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    if (isBoss(e)) {
      bossAlive = true;
      if (!e.burrowed && frac(e) >= BOT_OVERCHARGE_BOSS_FRAC) bossInReach = true;
    } else if (frac(e) >= BOT_OVERCHARGE_PANIC_FRAC) panic = true;
    if (isTargetable(e)) alive++;
  }

  // 1 orbital on the densest cluster
  if (o.orbital && s.abilities.orbital.cd <= 0 && !s.abilities.orbital.pending && alive >= 6) {
    const c = densestCluster(s);
    if (c) castOrbital(s, c.x, c.z);
  }

  // 2 Bastion Cannon, led by the shell's flight time
  if (o.cannon && s.abilities.cannon.cd <= 0) {
    const tgt = cannonTarget(s);
    if (tgt) {
      const p = predictPosition(tgt, CANNON_FLIGHT_TIME);
      fireCannon(s, p.x, p.z);
    }
  }

  // 3 overcharge on a boss in the kill zone, or as a panic button
  if (o.overcharge && s.abilities.overcharge.cd <= 0 && (bossInReach || panic)) castOvercharge(s);

  // 4 buy the cheapest upgrade (turret or cannon) if affordable; else 5 build next
  let acted = false;
  if (o.upgrades) {
    let best: Turret | null = null;
    let bestCost = Infinity;
    for (const t of s.turrets) {
      const c = nextUpgradeCost(t, o.branch);
      if (c !== null && (c < bestCost || (c === bestCost && best && t.id < best.id))) { best = t; bestCost = c; }
    }
    const cl = s.abilities.cannon.level;
    const cannonCost = o.cannon && cl < CANNON_LEVELS.length ? CANNON_LEVELS[cl]!.cost : Infinity;
    if (cannonCost < bestCost) {
      if (cannonCost <= s.money) { upgradeCannon(s); acted = true; }
    } else if (best && bestCost <= s.money) {
      if (best.level === 3) chooseBranch(s, best.id, o.branch);
      else upgradeTurret(s, best.id);
      acted = true;
    }
  }
  if (!acted && o.build) {
    for (const [padId, type] of BOT_BUILD_ORDER) {
      if (s.pads[padId]!.turretId !== null) continue;
      if (TURRETS[type].levels[0].cost <= s.money) placeTurret(s, padId, type);
      break; // strictly in order
    }
  }

  // 6 call waves early, except while a boss is alive or when the next wave is a boss wave
  if (o.callEarly && s.countdown > 0 && !bossAlive && !isBossWave(getWaveDef(s.seed, s.wave + 1))) callNextWave(s);
}
