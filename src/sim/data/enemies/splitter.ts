// Splitter definition (PHASE3 §P3-C, roadmap 3.3). Pure data; the burst lives in sim/kinds/enemies/splitter.ts.
// Breaks the pure single-target habit: the body is mid-weight, but its death releases SPLITTER_CHILDREN scuttlers at the
// same spot (their bounty is paid on top of this one). Scar wave-table insertions are P3-F's (golden re-baseline).
import type { EnemyDef } from '../../types';

/** Scuttlers released on death (sim/kinds/enemies/splitter.ts). */
export const SPLITTER_CHILDREN = 4;

export const SPLITTER: EnemyDef = {
  type: 'splitter', name: 'Splitter', available: true, endlessWeight: 2,
  hp: 150, shield: 0, armor: 2, speed: 3.8, mass: 2, bounty: 14, leak: 2, flying: false, boss: false, radius: 1.1,
};
