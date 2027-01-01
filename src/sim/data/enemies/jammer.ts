// Jammer definition — RESERVED STUB (P3-0). P3-C owns this file: tune the numbers, add endlessWeight, flip `available`.
// Spec: aura that cuts turret range nearby (EnemyHooks.rangeAura), priority target.
// Placeholder numbers, not balanced.
import type { EnemyDef } from '../../types';

export const JAMMER: EnemyDef = {
  type: 'jammer', name: 'Jammer', available: false,
  hp: 140, shield: 0, armor: 0, speed: 3.8, mass: 1.2, bounty: 20, leak: 1, flying: false, boss: false, radius: 0.9,
};
