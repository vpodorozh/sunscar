// Deterministic greedy autoplayer (balance tests, ?autoplay). PLAN M2 task 9.
import { ORBITAL } from './data/abilities';
import { TURRETS } from './data/turrets';
import { callNextWave, castOrbital, chooseBranch, placeTurret, startGame, upgradeTurret } from './commands';
import { branchCost, upgradeCost } from './economy';
import { dist2 } from './math';
import { isTargetable } from './targeting';
import type { Branch, GameState, Turret, TurretType } from './types';

export const BOT_INTERVAL = 0.5;

export const BOT_BUILD_ORDER: [number, TurretType][] = [
  [17, 'pulse'], [15, 'pulse'], [14, 'mortar'], [16, 'pulse'], [7, 'arc'], [13, 'stasis'],
  [20, 'flak'], [3, 'mortar'], [10, 'pulse'], [19, 'flak'], [21, 'lance'], [6, 'arc'],
  [2, 'pulse'], [11, 'mortar'], [18, 'lance'], [4, 'flak'], [9, 'stasis'], [1, 'pulse'],
  [8, 'pulse'], [0, 'mortar'], [12, 'flak'], [5, 'arc'],
];

export interface BotOptions {
  upgrades?: boolean; // default true
  build?: boolean; // default true
  branch?: Branch; // default 'A'
  orbital?: boolean; // default true
  callEarly?: boolean; // default true
}

export interface Bot { nextAt: number; opts: Required<BotOptions> }

export function createBot(opts: BotOptions = {}): Bot {
  return {
    nextAt: 0,
    opts: { upgrades: true, build: true, branch: 'A', orbital: true, callEarly: true, ...opts },
  };
}

function nextUpgradeCost(t: Turret, branch: Branch): number | null {
  if (t.level === 4) return null;
  return upgradeCost(t) ?? branchCost(t, branch);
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

/** Call every frame/step; acts at most once per BOT_INTERVAL of sim time. */
export function botTick(bot: Bot, s: GameState): void {
  if (s.phase === 'menu') { startGame(s); bot.nextAt = s.time; }
  if (s.phase !== 'countdown' && s.phase !== 'playing') return;
  if (s.time + 1e-9 < bot.nextAt) return;
  bot.nextAt = s.time + BOT_INTERVAL;
  const o = bot.opts;

  // 1 orbital on the densest cluster
  if (o.orbital && s.abilities.orbital.cd <= 0 && !s.abilities.orbital.pending) {
    let alive = 0;
    for (const e of s.enemies) if (isTargetable(e)) alive++;
    if (alive >= 6) {
      const c = densestCluster(s);
      if (c) castOrbital(s, c.x, c.z);
    }
  }

  // 2 upgrade the cheapest upgradable turret if affordable; else 3 build next
  let acted = false;
  if (o.upgrades) {
    let best: Turret | null = null;
    let bestCost = Infinity;
    for (const t of s.turrets) {
      const c = nextUpgradeCost(t, o.branch);
      if (c !== null && (c < bestCost || (c === bestCost && best && t.id < best.id))) { best = t; bestCost = c; }
    }
    if (best && bestCost <= s.money) {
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

  // 4 always call waves early
  if (o.callEarly && s.countdown > 0) callNextWave(s);
}
