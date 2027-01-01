// Phase-3 turret render models (PHASE3 §P3-0). Pre-filled; P3-B edits only rail.ts / mine.ts.
import type { TurretModel } from '../types';
import { MINE_MODEL } from './mine';
import { RAIL_MODEL } from './rail';

export const TURRET_MODELS = {
  rail: RAIL_MODEL,
  mine: MINE_MODEL,
} satisfies Record<string, TurretModel>;
