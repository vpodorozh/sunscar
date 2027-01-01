// Bot abilities: orbital on the densest cluster, led Bastion Cannon shots, overcharge (split from sim/bot.ts in P3-0).
import { CANNON_FLIGHT_TIME, ORBITAL } from '../data/abilities';
import { ENEMIES } from '../data/enemies';
import { castOrbital, castOvercharge, fireCannon } from '../commands';
import { botCmd, q } from './exec';
import { laneOf } from '../map';
import { dist2 } from '../math';
import { predictPosition } from '../predict';
import { isTargetable } from '../targeting';
import { platesLeft } from '../bosses/colossus';
import type { Enemy, GameState } from '../types';
import type { Bot } from './index';

/** Overcharge triggers: a surfaced boss past this fraction of its lane, or any enemy past the panic fraction. */
export const BOT_OVERCHARGE_BOSS_FRAC = 0.6;
export const BOT_OVERCHARGE_PANIC_FRAC = 0.85;

export function isBoss(e: Enemy): boolean {
  return ENEMIES[e.type].boss;
}

export function frac(s: GameState, e: Enemy): number {
  return e.dist / laneOf(s, e.lane).length;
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
    const k = isBoss(e) ? -1 : laneOf(s, e.lane).length - e.dist;
    if (k < bestK || (k === bestK && best && e.id < best.id)) { best = e; bestK = k; }
  }
  return best;
}

/** A Sand Colossus with its core exposed (every plate off), lowest id: the orbital's best use (P3-E). */
export function exposedColossus(s: GameState): Enemy | null {
  let best: Enemy | null = null;
  for (const e of s.enemies) {
    if (e.type !== 'colossus' || e.hp <= 0 || platesLeft(e) > 0) continue;
    if (!best || e.id < best.id) best = e;
  }
  return best;
}

/** Threat summary of one bot tick. */
export interface BotScan { alive: number; bossAlive: boolean; bossInReach: boolean; panic: boolean }

export function scan(s: GameState): BotScan {
  let alive = 0;
  let bossAlive = false;
  let bossInReach = false;
  let panic = false;
  for (const e of s.enemies) {
    if (e.hp <= 0) continue;
    if (isBoss(e)) {
      bossAlive = true;
      if (!e.burrowed && frac(s, e) >= BOT_OVERCHARGE_BOSS_FRAC) bossInReach = true;
    } else if (frac(s, e) >= BOT_OVERCHARGE_PANIC_FRAC) panic = true;
    if (isTargetable(e)) alive++;
  }
  return { alive, bossAlive, bossInReach, panic };
}

/** Steps 1–3 of a bot tick: orbital, cannon, overcharge. */
export function useAbilities(bot: Bot, s: GameState, sc: BotScan): void {
  const o = bot.opts;
  // 1 orbital: an exposed colossus core first (P3-E), else the densest cluster
  if (o.orbital && s.abilities.orbital.cd <= 0 && !s.abilities.orbital.pending) {
    const core = sc.bossAlive ? exposedColossus(s) : null;
    if (core) {
      const p = predictPosition(s, core, ORBITAL.delay);
      botCmd(bot, s, { c: 'castOrbital', x: q(p.x), z: q(p.z) }, () => castOrbital(s, p.x, p.z));
    } else if (sc.alive >= 6) {
      const c = densestCluster(s);
      if (c) botCmd(bot, s, { c: 'castOrbital', x: q(c.x), z: q(c.z) }, () => castOrbital(s, c.x, c.z));
    }
  }

  // 2 Bastion Cannon, led by the shell's flight time
  if (o.cannon && s.mods.cannonEnabled && s.abilities.cannon.cd <= 0) { // mods: cannonEnabled (No Bastion)
    const tgt = cannonTarget(s);
    if (tgt) {
      const p = predictPosition(s, tgt, CANNON_FLIGHT_TIME);
      botCmd(bot, s, { c: 'fireCannon', x: q(p.x), z: q(p.z) }, () => fireCannon(s, p.x, p.z));
    }
  }

  // 3 overcharge on a boss in the kill zone, or as a panic button
  if (o.overcharge && s.abilities.overcharge.cd <= 0 && (sc.bossInReach || sc.panic)) botCmd(bot, s, { c: 'castOvercharge' }, () => castOvercharge(s));
}
