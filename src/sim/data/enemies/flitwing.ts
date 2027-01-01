// Flitwing definition (DESIGN §5). Pure data; hooks (if any) live in sim/kinds/enemies/flitwing.ts.
import type { EnemyDef } from '../../types';

export const FLITWING: EnemyDef = {
  type: 'flitwing', name: 'Flitwing', available: true, endlessWeight: 2,
  hp: 50, shield: 0, armor: 0, speed: 8.0, mass: Infinity, bounty: 12, leak: 1, flying: true, boss: false, radius: 0.9,
};
