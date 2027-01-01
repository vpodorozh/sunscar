// Jammer hooks (PHASE3 §P3-C). rangeAura: turrets within JAMMER_AURA.radius get range × JAMMER_AURA.mult (read by
// effectiveRange in sim/turrets.ts). Its priority-target rule is the tie-break in sim/targeting.ts (jammerFirst).
import { JAMMER_AURA } from '../../data/enemies/jammer';
import type { EnemyHooks } from '../types';

export const JAMMER_HOOKS: EnemyHooks = {
  rangeAura: { radius: JAMMER_AURA.radius, mult: JAMMER_AURA.mult },
};
