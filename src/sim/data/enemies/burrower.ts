// Burrower definition (PHASE3 §P3-C, roadmap 3.3). Pure data; surfacing lives in sim/kinds/enemies/burrower.ts.
// Spawns burrowed (untargetable + immune, generic `Enemy.burrowed`), tunnels fast, surfaces past BURROWER_SURFACE of
// its lane and walks the rest: punishes defences stacked at the entrance.
import type { EnemyDef } from '../../types';

/** Fraction of the lane travelled underground. */
export const BURROWER_SURFACE = 1 / 3;

export const BURROWER: EnemyDef = {
  type: 'burrower', name: 'Burrower', available: true, endlessWeight: 2,
  spawnBurrowed: true, burrowSpeed: 5,
  hp: 220, shield: 0, armor: 4, speed: 3.4, mass: 2, bounty: 22, leak: 2, flying: false, boss: false, radius: 1.1,
};
