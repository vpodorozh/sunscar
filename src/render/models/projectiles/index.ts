// Projectile render models (PHASE3 §P3-0): the phase-1 kinds inline, phase-3 kinds from their own files.
import type { ProjectileKind } from '../../../sim/types';
import type { ProjectileModel } from '../types';
import { MINE_PROJECTILE } from './mine';
import { RAIL_PROJECTILE } from './rail';

export const PROJECTILE_MODELS: Record<ProjectileKind, ProjectileModel> = {
  mortar: { color: 0xff9a3a, size: 0.75 },
  bomblet: { color: 0xffb060, size: 0.45 },
  flak: { color: 0xffe14a, size: 0.45 },
  missile: { color: 0xfff0d0, size: 0.55 },
  cannon: { color: 0xffd080, size: 1.0 },
  rail: RAIL_PROJECTILE,
  mine: MINE_PROJECTILE,
};
