// Splitter definition — RESERVED STUB (P3-0). P3-C owns this file: tune the numbers, add endlessWeight, flip `available`.
// Spec (PHASE3 §P3-C): bursts into scuttlers on death (EnemyHooks.onDeath in sim/kinds/enemies/splitter.ts).
// Placeholder numbers, not balanced.
import type { EnemyDef } from '../../types';

export const SPLITTER: EnemyDef = {
  type: 'splitter', name: 'Splitter', available: false,
  hp: 180, shield: 0, armor: 2, speed: 3.6, mass: 2, bounty: 18, leak: 2, flying: false, boss: false, radius: 1.1,
};
