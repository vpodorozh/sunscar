// Per-entity sound contracts (PHASE3 §P3-0). sfx.ts consults these registries FIRST for phase-3 ids (after its
// per-frame voice caps); phase-1 entities keep their built-in branches. Recipes build on synth.ts (read-only for
// packages: compose its exported voices, or write a local recipe with the Engine voice API).
// Reserved events are routed like fx: surface → ENEMY_SFX[type], split → splitter, wallHit → bulwark,
// plateBreak / podLaunch → colossus, mineSeed → TURRET_SFX.mine.
import type { GameEvent } from '../../sim/types';
import type { Engine } from '../engine';
import type { P } from '../synth';

export interface TurretSfx {
  fire?(e: Engine, p: P, ev: Extract<GameEvent, { t: 'fire' }>): void;
  onEvent?(e: Engine, p: P, ev: GameEvent): void;
}

export interface EnemySfx {
  /** Absent = the built-in small / heavy death by size. */
  death?(e: Engine, p: P, ev: Extract<GameEvent, { t: 'death' }>): void;
  onEvent?(e: Engine, p: P, ev: GameEvent): void;
}

export interface ProjectileSfx {
  explode?(e: Engine, p: P, ev: Extract<GameEvent, { t: 'explode' }>): void;
}
