// Enemy registry (DESIGN §5, PHASE3 §P3-0, OVERVIEW C-7). One file per enemy in this folder; this index is the only
// table. P3-0 pre-filled every phase-3 id (stubs, `available: false`); packages edit only their own def file.
// Hooks: sim/kinds/enemies. Boss behaviours: sim/bosses.
import type { EnemyDef, EnemyType } from '../../types';
import { BULWARK } from './bulwark';
import { BURROWER } from './burrower';
import { COLOSSUS } from './colossus';
import { CRAWLER } from './crawler';
import { FLITWING } from './flitwing';
import { GUNSHIP } from './gunship';
import { JAMMER } from './jammer';
import { LEVIATHAN, LEVIATHAN_CYCLE } from './leviathan';
import { RAIDER } from './raider';
import { SCUTTLER } from './scuttler';
import { SHIELDBEARER } from './shieldbearer';
import { SPLITTER } from './splitter';
import { WALKER } from './walker';

/**
 * Every enemy def, stubs included. Registry order matters: it is the endless generator's weight order (determinism),
 * so phase-3 ids stay appended after the phase-1 eight.
 */
export const ENEMIES: Record<EnemyType, EnemyDef> = {
  scuttler: SCUTTLER,
  raider: RAIDER,
  shieldbearer: SHIELDBEARER,
  crawler: CRAWLER,
  flitwing: FLITWING,
  gunship: GUNSHIP,
  walker: WALKER,
  leviathan: LEVIATHAN,
  splitter: SPLITTER,
  jammer: JAMMER,
  burrower: BURROWER,
  bulwark: BULWARK,
  colossus: COLOSSUS,
};

/** Every enemy id, stubs included, registry order. */
export const ALL_ENEMY_TYPES = Object.keys(ENEMIES) as EnemyType[];

/** Enemies that can appear (`available`), registry order. */
export const ENEMY_TYPES: EnemyType[] = ALL_ENEMY_TYPES.filter((t) => ENEMIES[t].available);

export const isEnemyAvailable = (t: EnemyType): boolean => ENEMIES[t]?.available === true;

/** Endless weights of available enemies, registry order (sim/waves.ts generateEndlessWave). */
export function endlessWeights(): [EnemyType, number][] {
  const out: [EnemyType, number][] = [];
  for (const t of ENEMY_TYPES) {
    const w = ENEMIES[t].endlessWeight;
    if (w !== undefined && w > 0) out.push([t, w]);
  }
  return out;
}

/** Leviathan cycle (DESIGN §5.1); name kept from phase 1. */
export const BOSS = LEVIATHAN_CYCLE;
export { LEVIATHAN_CYCLE };

/** HP/shield multiplier for wave w (DESIGN §5). */
export function hpMult(w: number): number {
  const base = (n: number) => 1 + 0.12 * (n - 1) + 0.006 * (n - 1) * (n - 1);
  if (w <= 20) return base(Math.max(1, w));
  return base(20) * Math.pow(1.1, w - 20);
}
