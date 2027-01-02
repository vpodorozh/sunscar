// Map mechanic registry (MAPS2 §1.2, CAMPAIGN §4.3). Core files call these five entry points only; a map without `mechanic` never
// gets s.mech, so every hook is skipped and the game is byte-identical to the pre-MAPS2 build.
import { mapOf } from '../map';
import type { Enemy, GameState, MechanicDef, Result } from '../types';
import { BEAM } from './beam';
import { FLOOD } from './flood';
import { GATES } from './gates';
import { GROVE } from './grove';
import { VEINS } from './veins';
import { VENTS } from './vents';
import type { MechanicKind } from './types';

const KINDS: { [K in MechanicDef['kind']]: MechanicKind<Extract<MechanicDef, { kind: K }>> } = {
  grove: GROVE,
  flood: FLOOD,
  gates: GATES,
  beam: BEAM, // CAMPAIGN (package C)
  vents: VENTS, // CAMPAIGN (package C)
  veins: VEINS, // CAMPAIGN (package D)
};

const kindOf = (def: MechanicDef): MechanicKind => KINDS[def.kind] as MechanicKind;

/** createGame: set s.mech when the map carries a mechanic (leaves the key absent otherwise). */
export function initMech(s: GameState): void {
  const map = mapOf(s);
  const def = map.mechanic;
  if (!def) return;
  s.mech = kindOf(def).create(s, def, map);
}

export function updateMech(s: GameState, dt: number): void {
  const def = mapOf(s).mechanic;
  if (def && s.mech) kindOf(def).update(s, def, dt);
}

export function mechAuras(s: GameState): void {
  const def = mapOf(s).mechanic;
  if (def && s.mech) kindOf(def).auras?.(s, def);
}

export function mechAction(s: GameState, id: number): Result {
  const def = mapOf(s).mechanic;
  const k = def ? kindOf(def) : undefined;
  if (!def || !s.mech || !k?.action) return { ok: false, reason: 'invalid' };
  return k.action(s, def, id);
}

/** CAMPAIGN §4.3: step 9 (processDeaths), once per dead enemy. No-op for mechanics without a `death` hook. */
export function mechDeath(s: GameState, e: Enemy, bounty: number): void {
  const def = mapOf(s).mechanic;
  if (def && s.mech) kindOf(def).death?.(s, def, e, bounty);
}
