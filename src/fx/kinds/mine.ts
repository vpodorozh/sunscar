// Mine Layer fx (seeding, detonation, trail) — RESERVED STUB (P3-0). P3-B owns this file.
import type { ProjectileFx, TurretFx } from './types';

export const MINE_FX: TurretFx = {};

export const MINE_CHARGE_FX: ProjectileFx = {
  onExplode(api, e) { api.explosion(e.x, 0, e.z, Math.max(1, e.r), 0.6); },
};
