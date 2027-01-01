// Splitter fx (death style + reserved events) — RESERVED STUB (P3-0, built-in small death). P3-C owns this file.
import type { EnemyFx } from './types';

export const SPLITTER_FX: EnemyFx = {
  onDeath(api, e, pos) { api.deathSmall(e, pos); },
};
