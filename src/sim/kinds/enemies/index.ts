// Enemy hook registry (PHASE3 §P3-0). The phase-1 eight have no hooks (their rules live in the shared systems and,
// for the Leviathan, in sim/bosses/leviathan.ts). Phase-3 ids point at their own stub files; packages edit only those.
import type { EnemyType } from '../../types';
import type { EnemyHooks } from '../types';
import { BULWARK_HOOKS } from './bulwark';
import { BURROWER_HOOKS } from './burrower';
import { COLOSSUS_HOOKS } from './colossus';
import { JAMMER_HOOKS } from './jammer';
import { SPLITTER_HOOKS } from './splitter';

const NONE: EnemyHooks = Object.freeze({});

export const ENEMY_HOOKS: Record<EnemyType, EnemyHooks> = {
  scuttler: NONE,
  raider: NONE,
  shieldbearer: NONE,
  crawler: NONE,
  flitwing: NONE,
  gunship: NONE,
  walker: NONE,
  leviathan: NONE,
  splitter: SPLITTER_HOOKS,
  jammer: JAMMER_HOOKS,
  burrower: BURROWER_HOOKS,
  bulwark: BULWARK_HOOKS,
  colossus: COLOSSUS_HOOKS,
};
