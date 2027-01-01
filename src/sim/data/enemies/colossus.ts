// Sand Colossus definition — RESERVED STUB (P3-0). P3-E owns this file: tune the numbers, add endlessWeight, flip `available`.
// Spec (PHASE3 §P3-E): always-visible walker-fortress boss, three armour plates, scuttler pods (sim/bosses/colossus.ts).
// Placeholder numbers, not balanced.
import type { EnemyDef } from '../../types';

export const COLOSSUS: EnemyDef = {
  type: 'colossus', name: 'Sand Colossus', available: false,
  hp: 4200, shield: 0, armor: 8, speed: 1.4, mass: Infinity, bounty: 600, leak: 14, flying: false, boss: true, radius: 3.4,
};
