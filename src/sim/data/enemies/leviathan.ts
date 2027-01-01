// Leviathan definition (DESIGN §5). Pure data; hooks (if any) live in sim/kinds/enemies/leviathan.ts.
import type { EnemyDef } from '../../types';

/** Leviathan burrow / surface cycle (DESIGN §5.1). Behaviour: sim/bosses/leviathan.ts. */
export const LEVIATHAN_CYCLE = {
  burrowTime: 6,
  surfaceTime: 10,
  burrowedSpeed: 3.2,
  surfacedSpeed: 1.6,
  stunRadius: 12,
  stunDuration: 2.5,
  segments: 14,
  segmentSpacing: 2.2,
};

export const LEVIATHAN: EnemyDef = {
  type: 'leviathan', name: 'Leviathan', available: true, spawnBurrowed: true, burrowSpeed: LEVIATHAN_CYCLE.burrowedSpeed,
  hp: 1750, shield: 0, armor: 6, speed: 1.6, mass: Infinity, bounty: 500, leak: 12, flying: false, boss: true, radius: 3,
};
