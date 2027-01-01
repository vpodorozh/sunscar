// Turret registry (DESIGN §4.1, PHASE3 §P3-0, OVERVIEW C-7). One file per turret in this folder; this index is the
// only table. Adding a turret = its def file + one line in ALL (P3-0 pre-filled every phase-3 id; packages edit
// only their own def file and flip `available`). Behaviour: sim/kinds/turrets.
import type { TurretDef, TurretType } from '../../types';
import { ARC } from './arc';
import { FLAK } from './flak';
import { LANCE } from './lance';
import { MINE } from './mine';
import { MORTAR } from './mortar';
import { PULSE } from './pulse';
import { RAIL } from './rail';
import { STASIS } from './stasis';

export { MORTAR_FLIGHT_TIME } from './mortar';
export { FLAK_SHELL_SPEED, MISSILE_SPEED } from './flak';
export { ARC_JUMP_RANGE } from './arc';
export { LANCE_BEAM_WIDTH } from './lance';

/** Every turret def, stubs included (ids are reserved; lookups by type never miss). Order = hotkey order. */
export const TURRETS: Record<TurretType, TurretDef> = {
  pulse: PULSE,
  mortar: MORTAR,
  arc: ARC,
  lance: LANCE,
  flak: FLAK,
  stasis: STASIS,
  rail: RAIL,
  mine: MINE,
};

/** Every turret id, stubs included, hotkey order. */
export const ALL_TURRET_TYPES = (Object.keys(TURRETS) as TurretType[]).sort((a, b) => TURRETS[a].hotkey - TURRETS[b].hotkey);

/** Playable turrets (`available`), hotkey order: build bar, bot, feats, coach. */
export const TURRET_TYPES: TurretType[] = ALL_TURRET_TYPES.filter((t) => TURRETS[t].available);

export const isTurretAvailable = (t: TurretType): boolean => TURRETS[t]?.available === true;
