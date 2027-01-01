// Raider definition (DESIGN §5). Pure data; hooks (if any) live in sim/kinds/enemies/raider.ts.
import type { EnemyDef } from '../../types';

export const RAIDER: EnemyDef = {
  type: 'raider', name: 'Raider', available: true, endlessWeight: 2,
  hp: 40, shield: 0, armor: 0, speed: 4.5, mass: 1, bounty: 7, leak: 1, flying: false, boss: false, radius: 0.8,
};
