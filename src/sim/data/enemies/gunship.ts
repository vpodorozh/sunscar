// Gunship definition (DESIGN §5). Pure data; hooks (if any) live in sim/kinds/enemies/gunship.ts.
import type { EnemyDef } from '../../types';

export const GUNSHIP: EnemyDef = {
  type: 'gunship', name: 'Gunship', available: true, endlessWeight: 2,
  hp: 320, shield: 0, armor: 4, speed: 4.5, mass: Infinity, bounty: 40, leak: 3, flying: true, boss: false, radius: 1.6,
};
