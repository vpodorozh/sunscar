// Rail Driver behaviour — RESERVED STUB (P3-0). P3-B owns this file.
// Contract (sim/kinds/types.ts): `fire(s, t, st, target, range)` at step 6. Spec: hitscan line from the turret through
// the target out to `range`, piercing ground enemies on the line (st.pierce caps the count; use
// pointSegmentDistance like Sun Lance); Shockline (st.strip) spawns a 'rail' projectile (sim/kinds/projectiles/rail.ts)
// that burns along the line. Emit the `fire` event via ./fireEvent with every pierced id.
import type { TurretKind } from '../types';

export const RAIL_KIND: TurretKind = {};
