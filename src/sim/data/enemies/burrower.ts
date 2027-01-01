// Burrower definition — RESERVED STUB (P3-0). P3-C owns this file: tune the numbers, add endlessWeight, flip `available`.
// Spec: spawns burrowed (spawnBurrowed), surfaces after the first third of its lane (EnemyHooks.onStep).
// Placeholder numbers, not balanced.
import type { EnemyDef } from '../../types';

export const BURROWER: EnemyDef = {
  type: 'burrower', name: 'Burrower', available: false,
  spawnBurrowed: true, burrowSpeed: 5,
  hp: 220, shield: 0, armor: 4, speed: 3.4, mass: 2, bounty: 22, leak: 2, flying: false, boss: false, radius: 1.1,
};
