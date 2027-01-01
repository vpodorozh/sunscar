// Jammer hooks — RESERVED STUB (P3-0). P3-C owns this file.
// Contract: EnemyHooks in sim/kinds/types.ts (call sites listed there). Spec: rangeAura { radius, mult < 1 } (read by effectiveRange in sim/turrets.ts). Priority-target behaviour
// must come from data (hp/shield) or be reported: targeting.ts is not a package file.
import type { EnemyHooks } from '../types';

export const JAMMER_HOOKS: EnemyHooks = {};
