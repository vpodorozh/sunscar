// Build-bar contents (PHASE3 §P3-0): which turret cards exist and which hotkey builds what. Cards come from the
// turret registry (`available` only; `?allturrets` shows the reserved stubs too, for layout tests); Arsenal locks
// (UiState.lockedTurrets, set by features/turret-unlocks.ts) hide a card and its hotkey.
import { ALL_TURRET_TYPES, TURRETS, TURRET_TYPES } from '../sim/data/turrets';
import type { TurretType } from '../sim/types';

/** Cards the bar builds, hotkey order. */
export function barTurrets(opts: { allturrets?: boolean }): TurretType[] {
  return opts.allturrets ? [...ALL_TURRET_TYPES] : [...TURRET_TYPES];
}

/** Turret a digit hotkey builds, or null (no such card / locked). */
export function turretForHotkey(n: number, opts: { allturrets?: boolean }, locked: ReadonlySet<TurretType>): TurretType | null {
  for (const t of barTurrets(opts)) if (TURRETS[t].hotkey === n && !locked.has(t)) return t;
  return null;
}
