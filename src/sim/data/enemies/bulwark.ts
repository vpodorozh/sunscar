// Bulwark definition (PHASE3 §P3-C, roadmap 3.3). Pure data; the wall lives in sim/kinds/enemies/bulwark.ts.
// A slow frontal energy wall that soaks direct hits on the enemies marching behind it until the wall breaks; splash
// and shots from the side go around it (rewards pads past bends and splash turrets).
import type { EnemyDef } from '../../types';

export const BULWARK_WALL = {
  /** Wall HP as a fraction of the Bulwark's own (wave-scaled) max HP. */
  hpFrac: 0.8,
  /** Protected zone: same lane, up to `depth` behind the Bulwark (lane arc length). */
  depth: 9,
  /** Shooter must be within this cosine of the Bulwark's facing to hit the wall (0.5 = ±60°); wider = flank. */
  frontCos: 0.5,
} as const;

export const BULWARK: EnemyDef = {
  type: 'bulwark', name: 'Bulwark', available: true, endlessWeight: 1,
  hp: 600, shield: 0, armor: 6, speed: 2.2, mass: 6, bounty: 45, leak: 3, flying: false, boss: false, radius: 1.6,
};
