// Bulwark definition — RESERVED STUB (P3-0). P3-C owns this file: tune the numbers, add endlessWeight, flip `available`.
// Spec: frontal wall absorbing hits for enemies behind it (EnemyHooks.interceptDamage) until broken or flanked.
// Placeholder numbers, not balanced.
import type { EnemyDef } from '../../types';

export const BULWARK: EnemyDef = {
  type: 'bulwark', name: 'Bulwark', available: false,
  hp: 600, shield: 0, armor: 6, speed: 2.2, mass: 6, bounty: 45, leak: 3, flying: false, boss: false, radius: 1.6,
};
