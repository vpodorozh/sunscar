// Target candidate filtering and target modes (DESIGN §4.2).
import { ENEMIES } from './data/enemies';
import { TURRETS } from './data/turrets';
import { laneOf } from './map';
import { dist2 } from './math';
import type { Enemy, GameState, TargetMode, Turret, TurretLevelStats } from './types';

export function isTargetable(e: Enemy): boolean {
  return e.hp > 0 && !e.burrowed;
}

/** Lower is better. */
export function modeKey(s: GameState, e: Enemy, mode: TargetMode, tx: number, tz: number): number {
  switch (mode) {
    case 'first': return laneOf(s, e.lane).length - e.dist;
    case 'last': return -(laneOf(s, e.lane).length - e.dist);
    case 'strongest': return -(e.hp + e.shield);
    case 'weakest': return e.hp + e.shield;
    case 'closest': return dist2(tx, tz, e.x, e.z);
  }
}

export function inRange(t: { x: number; z: number }, e: Enemy, range: number, minRange = 0): boolean {
  const d2 = dist2(t.x, t.z, e.x, e.z);
  return d2 <= range * range && d2 >= minRange * minRange;
}

/**
 * P3-C Jammer priority: under `first` / `strongest`, a Jammer wins against a non-Jammer whose key is within this
 * tolerance (`first`: lane arc length; `strongest`: fraction of the larger HP). Identity while no Jammer is involved.
 */
const JAMMER_TIE = { first: 3, strongest: 0.25 } as const;

function jammerFirst(a: Enemy, ka: number, b: Enemy, kb: number, mode: TargetMode): boolean | null {
  if ((a.type === 'jammer') === (b.type === 'jammer')) return null;
  let tol: number;
  if (mode === 'first') tol = JAMMER_TIE.first;
  else if (mode === 'strongest') tol = JAMMER_TIE.strongest * Math.max(-ka, -kb);
  else return null;
  return Math.abs(ka - kb) <= tol ? a.type === 'jammer' : null;
}

function better(a: Enemy, ka: number, b: Enemy | null, kb: number, mode: TargetMode): boolean {
  if (!b) return true;
  const j = jammerFirst(a, ka, b, kb, mode);
  if (j !== null) return j;
  return ka < kb || (ka === kb && a.id < b.id);
}

/**
 * Pick one target for turret t with the given stats and effective range.
 * Applies air/ground filters, air-first preference, min range, burrowed exclusion.
 */
export function findTarget(s: GameState, t: Turret, stats: TurretLevelStats, range: number, mode: TargetMode = t.mode): Enemy | null {
  const def = TURRETS[t.type];
  let bestAir: Enemy | null = null;
  let bestAirK = 0;
  let best: Enemy | null = null;
  let bestK = 0;
  const minR = stats.minRange ?? 0;
  const list = s.enemies;
  for (let i = 0; i < list.length; i++) {
    const e = list[i]!;
    if (!isTargetable(e)) continue;
    const flying = ENEMIES[e.type].flying;
    if (flying ? !def.canHitAir : !def.canHitGround) continue;
    if (!inRange(t, e, range, minR)) continue;
    const k = modeKey(s, e, mode, t.x, t.z);
    if (def.airFirst && flying) {
      if (better(e, k, bestAir, bestAirK, mode)) { bestAir = e; bestAirK = k; }
    } else if (better(e, k, best, bestK, mode)) {
      best = e; bestK = k;
    }
  }
  // air-first turrets keep flyers separate; everything else competes in `best`
  return bestAir ?? best;
}

/** Up to `max` distinct targets ordered by the turret's mode (air first if the turret prefers air). */
export function findTargets(s: GameState, t: Turret, stats: TurretLevelStats, range: number, max: number): Enemy[] {
  const def = TURRETS[t.type];
  const minR = stats.minRange ?? 0;
  const cands: { e: Enemy; k: number; air: number }[] = [];
  for (const e of s.enemies) {
    if (!isTargetable(e)) continue;
    const flying = ENEMIES[e.type].flying;
    if (flying ? !def.canHitAir : !def.canHitGround) continue;
    if (!inRange(t, e, range, minR)) continue;
    cands.push({ e, k: modeKey(s, e, t.mode, t.x, t.z), air: def.airFirst && flying ? 0 : 1 });
  }
  cands.sort((a, b) => a.air - b.air || a.k - b.k || a.e.id - b.e.id);
  return cands.slice(0, max).map((c) => c.e);
}
