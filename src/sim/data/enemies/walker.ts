// Walker definition (DESIGN §5). Pure data; hooks (if any) live in sim/kinds/enemies/walker.ts.
import type { EnemyDef } from '../../types';

export const WALKER: EnemyDef = {
  type: 'walker', name: 'Walker', available: true, endlessWeight: 2,
  hp: 900, shield: 0, armor: 14, speed: 2.0, mass: 8, bounty: 80, leak: 5, flying: false, boss: false, radius: 1.8,
};
