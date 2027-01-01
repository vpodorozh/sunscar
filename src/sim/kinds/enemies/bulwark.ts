// Bulwark hooks — RESERVED STUB (P3-0). P3-C owns this file.
// Contract: EnemyHooks in sim/kinds/types.ts (call sites listed there). Spec: interceptDamage(s, self, target, dmg, hit): absorb hits on enemies in a cone behind `self` (same
// lane, smaller dist) into self.data.wall until it breaks; splash hits (hit.splash) and side hits bypass.
import type { EnemyHooks } from '../types';

export const BULWARK_HOOKS: EnemyHooks = {};
