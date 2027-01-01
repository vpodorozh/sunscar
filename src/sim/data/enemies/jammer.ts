// Jammer definition (PHASE3 §P3-C, roadmap 3.3). Pure data; the aura lives in sim/kinds/enemies/jammer.ts and the
// target-priority tie-break in sim/targeting.ts. Fragile on purpose: it is a priority target, not a tank.
import type { EnemyDef } from '../../types';

/** Turrets within JAMMER_AURA.radius of a live Jammer get range × JAMMER_AURA.mult (smallest aura wins). */
export const JAMMER_AURA = { radius: 9, mult: 0.7 } as const;

export const JAMMER: EnemyDef = {
  type: 'jammer', name: 'Jammer', available: true, endlessWeight: 1,
  hp: 120, shield: 0, armor: 0, speed: 3.8, mass: 1.2, bounty: 20, leak: 1, flying: false, boss: false, radius: 0.9,
};
