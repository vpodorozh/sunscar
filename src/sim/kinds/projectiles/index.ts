// Projectile kind registry (PHASE3 §P3-0). Pre-filled for every ProjectileKind; P3-B edits only rail.ts / mine.ts.
import type { ProjectileKind } from '../../types';
import type { ProjectileKindDef } from '../types';
import { CANNON_SHELL } from './cannon';
import { FLAK_SHELL } from './flak';
import { MINE_CHARGE } from './mine';
import { MORTAR_SHELL } from './mortar';
import { RAIL_STRIP } from './rail';

export const PROJECTILE_KINDS: Record<ProjectileKind, ProjectileKindDef> = {
  mortar: MORTAR_SHELL,
  bomblet: MORTAR_SHELL,
  flak: FLAK_SHELL,
  missile: FLAK_SHELL,
  cannon: CANNON_SHELL,
  rail: RAIL_STRIP,
  mine: MINE_CHARGE,
};
