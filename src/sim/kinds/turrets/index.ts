// Turret behaviour registry (PHASE3 §P3-0). Pre-filled for every TurretType; packages edit only their kind file.
import type { TurretType } from '../../types';
import type { TurretKind } from '../types';
import { ARC_KIND } from './arc';
import { FLAK_KIND } from './flak';
import { LANCE_KIND } from './lance';
import { MINE_KIND } from './mine';
import { MORTAR_KIND } from './mortar';
import { PULSE_KIND } from './pulse';
import { RAIL_KIND } from './rail';
import { STASIS_KIND } from './stasis';

export const TURRET_KINDS: Record<TurretType, TurretKind> = {
  pulse: PULSE_KIND,
  mortar: MORTAR_KIND,
  arc: ARC_KIND,
  lance: LANCE_KIND,
  flak: FLAK_KIND,
  stasis: STASIS_KIND,
  rail: RAIL_KIND,
  mine: MINE_KIND,
};
