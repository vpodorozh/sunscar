// Boss behaviour table (PHASE3 §P3-0): one file per boss; keyed by EnemyType (defs with `boss: true`).
import type { EnemyType } from '../types';
import type { BossBehavior } from '../kinds/types';
import { COLOSSUS_BOSS } from './colossus';
import { LEVIATHAN_BOSS } from './leviathan';

export const BOSSES: Partial<Record<EnemyType, BossBehavior>> = {
  leviathan: LEVIATHAN_BOSS,
  colossus: COLOSSUS_BOSS,
};
