// Shieldbearer definition (DESIGN §5). Pure data; hooks (if any) live in sim/kinds/enemies/shieldbearer.ts.
import type { EnemyDef } from '../../types';

export const SHIELDBEARER: EnemyDef = {
  type: 'shieldbearer', name: 'Shieldbearer', available: true, endlessWeight: 3,
  hp: 60, shield: 50, armor: 0, speed: 4.0, mass: 1.2, bounty: 14, leak: 1, flying: false, boss: false, radius: 0.9,
};
