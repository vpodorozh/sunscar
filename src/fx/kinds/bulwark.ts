// Bulwark fx (death style + reserved events) — RESERVED STUB (P3-0, built-in heavy death). P3-C owns this file.
import type { EnemyFx } from './types';

export const BULWARK_FX: EnemyFx = {
  onDeath(api, e, pos) { api.deathHeavy(e, pos); },
};
