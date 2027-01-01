// Splitter hooks — RESERVED STUB (P3-0). P3-C owns this file.
// Contract: EnemyHooks in sim/kinds/types.ts (call sites listed there). Spec: onDeath: spawn 4 scuttlers at e.dist on e.lane with e.wave (spawnEnemy counts them in
// waveRemaining, so the wave stays open until they die); emit { t: 'split' }.
import type { EnemyHooks } from '../types';

export const SPLITTER_HOOKS: EnemyHooks = {};
