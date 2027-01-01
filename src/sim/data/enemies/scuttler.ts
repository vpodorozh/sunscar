// Scuttler definition (DESIGN §5). Pure data; hooks (if any) live in sim/kinds/enemies/scuttler.ts.
import type { EnemyDef } from '../../types';

export const SCUTTLER: EnemyDef = {
  type: 'scuttler', name: 'Scuttler', available: true, endlessWeight: 3,
  hp: 14, shield: 0, armor: 0, speed: 7.5, mass: 0.5, bounty: 3, leak: 1, flying: false, boss: false, radius: 0.6,
};
