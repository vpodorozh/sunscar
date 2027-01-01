// Phase-3 fx registries (PHASE3 §P3-0), consulted by juice.ts before its built-in branches. Pre-filled for every
// phase-3 id; packages edit only their own files.
import type { EnemyType, ProjectileKind, TurretType } from '../../sim/types';
import { BULWARK_FX } from './bulwark';
import { BURROWER_FX } from './burrower';
import { COLOSSUS_FX } from './colossus';
import { JAMMER_FX } from './jammer';
import { MINE_CHARGE_FX, MINE_FX } from './mine';
import { RAIL_FX, RAIL_STRIP_FX } from './rail';
import { SPLITTER_FX } from './splitter';
import type { EnemyFx, ProjectileFx, TurretFx } from './types';

export const TURRET_FX: Partial<Record<TurretType, TurretFx>> = { rail: RAIL_FX, mine: MINE_FX };
export const PROJECTILE_FX: Partial<Record<ProjectileKind, ProjectileFx>> = { rail: RAIL_STRIP_FX, mine: MINE_CHARGE_FX };
export const ENEMY_FX: Partial<Record<EnemyType, EnemyFx>> = {
  splitter: SPLITTER_FX, jammer: JAMMER_FX, burrower: BURROWER_FX, bulwark: BULWARK_FX, colossus: COLOSSUS_FX,
};
