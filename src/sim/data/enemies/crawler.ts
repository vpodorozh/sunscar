// Crawler definition (DESIGN §5). Pure data; hooks (if any) live in sim/kinds/enemies/crawler.ts.
import type { EnemyDef } from '../../types';

export const CRAWLER: EnemyDef = {
  type: 'crawler', name: 'Crawler', available: true, endlessWeight: 3,
  hp: 260, shield: 0, armor: 8, speed: 2.6, mass: 3, bounty: 26, leak: 2, flying: false, boss: false, radius: 1.3,
};
