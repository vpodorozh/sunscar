// Sand Colossus definition (PHASE3 §P3-E, roadmap 3.4). Pure data; the plate / pod cycle lives in sim/bosses/colossus.ts
// and the per-enemy state is set up by sim/kinds/enemies/colossus.ts (onSpawn).
// The Glasspan and Twin Maw finale boss: a towering walker-fortress that never burrows, so it plays opposite to the
// Leviathan — always visible, a damage race. Three armour plates soak everything until they are shot off (only
// COLOSSUS_CYCLE.coreLeak of a hit reaches the core while any plate stands), and every podInterval seconds it lobs
// scuttler pods that land mid-lane.
import type { EnemyDef } from '../../types';

export const COLOSSUS_CYCLE = {
  /** Armour plates, broken in order 0 → 1 → 2 (front, left flank, right flank). */
  plates: 3,
  /** HP of each plate as a fraction of the colossus' maxHp (so plates scale with wave and hpScale). */
  plateFrac: 0.26,
  /** Fraction of a hit that reaches the core while any plate stands. */
  coreLeak: 0.12,
  /** Stagger on a plate break (clamped by BOSS_STUN_CAP like every boss stun). */
  breakStagger: 0.3,
  /** First volley after spawn, then every podInterval seconds (sim time). */
  podFirst: 7,
  podInterval: 10,
  /** Pods per volley (spread over the map's ground lanes, own lane first) and scuttlers per pod. */
  podsPerVolley: 2,
  podScuttlers: 4,
  /** Seconds between launch and landing (the scuttlers spawn on landing). */
  podFlight: 1.4,
  /** Landing point: this fraction of the remaining lane ahead of the colossus (own lane) / of the lane (other lanes). */
  podNear: 0.3,
  podFar: 0.6,
  /** Lane spacing of the scuttlers of one pod. */
  podSpread: 0.6,
};

export const COLOSSUS: EnemyDef = {
  type: 'colossus', name: 'Sand Colossus', available: true,
  hp: 2100, shield: 0, armor: 8, speed: 1.35, mass: Infinity, bounty: 600, leak: 14, flying: false, boss: true, radius: 3.4,
};
