// Phase-3 enemy render models (PHASE3 §P3-0). Pre-filled; P3-C / P3-E edit only their own files.
import type { EnemyModel } from '../types';
import { BULWARK_MODEL } from './bulwark';
import { BURROWER_MODEL } from './burrower';
import { COLOSSUS_MODEL } from './colossus';
import { JAMMER_MODEL } from './jammer';
import { SPLITTER_MODEL } from './splitter';

export const ENEMY_MODELS = {
  splitter: SPLITTER_MODEL,
  jammer: JAMMER_MODEL,
  burrower: BURROWER_MODEL,
  bulwark: BULWARK_MODEL,
  colossus: COLOSSUS_MODEL,
} satisfies Record<string, EnemyModel>;
