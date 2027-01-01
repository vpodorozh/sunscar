// Mine Layer behaviour — RESERVED STUB (P3-0). P3-B owns this file.
// Contract (sim/kinds/types.ts): `onIdle(s, t, st, range, dt)` runs every step without a target (t.idleT counts up);
// seed 'mine' projectiles (sim/kinds/projectiles/mine.ts) on lane points within range once t.idleT ≥ st.mines.idleDelay,
// one per st.mines.seedInterval (t.data keeps the timer), at most st.mines.cap live per turret (count s.projectiles by
// ownerId). Randomness only via rand(s). Emit { t: 'mineSeed' } per mine. `fire` may stay absent (mines do the damage).
import type { TurretKind } from '../types';

export const MINE_KIND: TurretKind = {};
