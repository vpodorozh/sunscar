// Phase-3 sound registries (PHASE3 §P3-0), consulted by sfx.ts before its built-in branches. Pre-filled; packages
// edit only their own files.
import type { EnemyType, ProjectileKind, TurretType } from '../../sim/types';
import { BULWARK_SFX } from './bulwark';
import { BURROWER_SFX } from './burrower';
import { COLOSSUS_SFX } from './colossus';
import { JAMMER_SFX } from './jammer';
import { MINE_CHARGE_SFX, MINE_SFX } from './mine';
import { RAIL_SFX, RAIL_STRIP_SFX } from './rail';
import { SPLITTER_SFX } from './splitter';
import type { EnemySfx, ProjectileSfx, TurretSfx } from './types';

export const TURRET_SFX: Partial<Record<TurretType, TurretSfx>> = { rail: RAIL_SFX, mine: MINE_SFX };
export const PROJECTILE_SFX: Partial<Record<ProjectileKind, ProjectileSfx>> = { rail: RAIL_STRIP_SFX, mine: MINE_CHARGE_SFX };
export const ENEMY_SFX: Partial<Record<EnemyType, EnemySfx>> = {
  splitter: SPLITTER_SFX, jammer: JAMMER_SFX, burrower: BURROWER_SFX, bulwark: BULWARK_SFX, colossus: COLOSSUS_SFX,
};
