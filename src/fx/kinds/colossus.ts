// Sand Colossus fx (death style + reserved events) — RESERVED STUB (P3-0, built-in heavy death). P3-E owns this file.
import type { EnemyFx } from './types';

export const COLOSSUS_FX: EnemyFx = {
  onDeath(api, e, pos) { api.deathHeavy(e, pos); },
};
