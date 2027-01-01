// Mine Layer definition — RESERVED STUB (P3-0). P3-B owns this file: fill the numbers, then flip `available`.
// Spec (PHASE3 §P3-B): idle for `mines.idleDelay` s → seeds mines (projectile kind 'mine') on lane points in range,
// contact detonation with a chain bonus; Cluster Field, Tremor Charge (BossBehavior.forceSurface). Placeholder numbers.
import type { TurretDef } from '../../types';

export const MINE: TurretDef = {
  type: 'mine', available: false, botRole: 'area', name: 'Mine Layer', hotkey: 8, canHitAir: false, canHitGround: true, airFirst: false,
  defaultMode: 'first', delivery: 'seed',
  levels: [
    { cost: 150, damage: 60, rate: 1, range: 14, splash: 3, mines: { cap: 4, trigger: 1.6, idleDelay: 1, seedInterval: 0.8, chainRadius: 5, chainBonus: 0.25 } },
    { cost: 120, damage: 90, rate: 1, range: 15, splash: 3.2, mines: { cap: 5, trigger: 1.6, idleDelay: 1, seedInterval: 0.7, chainRadius: 5, chainBonus: 0.25 } },
    { cost: 200, damage: 130, rate: 1, range: 16, splash: 3.4, mines: { cap: 6, trigger: 1.6, idleDelay: 1, seedInterval: 0.6, chainRadius: 5, chainBonus: 0.3 } },
  ],
  branches: {
    A: { cost: 360, damage: 80, rate: 1, range: 16, splash: 2.6, mines: { cap: 12, trigger: 1.4, idleDelay: 1, seedInterval: 0.35, chainRadius: 5, chainBonus: 0.3 } },
    B: { cost: 360, damage: 200, rate: 1, range: 16, splash: 4, tremorRadius: 8, mines: { cap: 5, trigger: 1.8, idleDelay: 1, seedInterval: 0.7, chainRadius: 5, chainBonus: 0.3 } },
  },
  branchNames: { A: 'Cluster Field', B: 'Tremor Charge' },
};
