// Burrower hooks — RESERVED STUB (P3-0). P3-C owns this file.
// Contract: EnemyHooks in sim/kinds/types.ts (call sites listed there). Spec: the def's spawnBurrowed makes it untargetable + immune; onStep clears e.burrowed once
// e.dist >= laneOf(s, e.lane).length / 3 and emits { t: 'surface' }.
import type { EnemyHooks } from '../types';

export const BURROWER_HOOKS: EnemyHooks = {};
