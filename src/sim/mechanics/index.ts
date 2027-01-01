// Map mechanic registry (MAPS2 §1.2). Core files call these four entry points only; a map without `mechanic` never
// gets s.mech, so every hook is skipped and the game is byte-identical to the pre-MAPS2 build.
import { mapOf } from '../map';
import type { GameState, MechanicDef, Result } from '../types';
import { FLOOD } from './flood';
import { GATES } from './gates';
import { GROVE } from './grove';
import type { MechanicKind } from './types';

const KINDS: { [K in MechanicDef['kind']]: MechanicKind<Extract<MechanicDef, { kind: K }>> } = {
  grove: GROVE,
  flood: FLOOD,
  gates: GATES,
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
