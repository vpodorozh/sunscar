// Enemy table (DESIGN §5).
import type { EnemyDef, EnemyType } from '../types';

export const ENEMIES: Record<EnemyType, EnemyDef> = {
  scuttler:     { type: 'scuttler',     hp: 14,   shield: 0,  armor: 0,  speed: 7.5, mass: 0.5,      bounty: 3,   leak: 1,  flying: false, boss: false, radius: 0.6 },
  raider:       { type: 'raider',       hp: 40,   shield: 0,  armor: 0,  speed: 4.5, mass: 1,        bounty: 7,   leak: 1,  flying: false, boss: false, radius: 0.8 },
  shieldbearer: { type: 'shieldbearer', hp: 60,   shield: 50, armor: 0,  speed: 4.0, mass: 1.2,      bounty: 14,  leak: 1,  flying: false, boss: false, radius: 0.9 },
  crawler:      { type: 'crawler',      hp: 260,  shield: 0,  armor: 8,  speed: 2.6, mass: 3,        bounty: 26,  leak: 2,  flying: false, boss: false, radius: 1.3 },
  flitwing:     { type: 'flitwing',     hp: 50,   shield: 0,  armor: 0,  speed: 8.0, mass: Infinity, bounty: 12,  leak: 1,  flying: true,  boss: false, radius: 0.9 },
  gunship:      { type: 'gunship',      hp: 320,  shield: 0,  armor: 4,  speed: 4.5, mass: Infinity, bounty: 40,  leak: 3,  flying: true,  boss: false, radius: 1.6 },
  walker:       { type: 'walker',       hp: 900,  shield: 0,  armor: 14, speed: 2.0, mass: 8,        bounty: 80,  leak: 5,  flying: false, boss: false, radius: 1.8 },
  leviathan:    { type: 'leviathan',    hp: 5000, shield: 0,  armor: 6,  speed: 1.6, mass: Infinity, bounty: 500, leak: 12, flying: false, boss: true,  radius: 3 },
};

export const ENEMY_TYPES = Object.keys(ENEMIES) as EnemyType[];

/** Leviathan cycle (DESIGN §5.1). */
export const BOSS = {
  burrowTime: 6,
  surfaceTime: 10,
  burrowedSpeed: 3.2,
  surfacedSpeed: 1.6,
  stunRadius: 12,
  stunDuration: 2.5,
  segments: 14,
  segmentSpacing: 2.2,
};

/** HP/shield multiplier for wave w (DESIGN §5). */
export function hpMult(w: number): number {
  const base = (n: number) => 1 + 0.12 * (n - 1) + 0.006 * (n - 1) * (n - 1);
  if (w <= 20) return base(Math.max(1, w));
  return base(20) * Math.pow(1.1, w - 20);
}
