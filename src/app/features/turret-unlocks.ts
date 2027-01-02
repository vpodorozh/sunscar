// Build-bar locks. Writes UiState.lockedTurrets (read by Hud and input); the sim is unaware (the bot plays every
// `available` turret).
// - Arsenal (P3-0): phase-3 turrets stay off the build bar and their hotkeys until bought. `?allturrets` (layout
//   tests) shows every card regardless.
// - CAMPAIGN §2.3: during a mission only the mission's `allow` list is offered (the sim refuses the rest with
//   'disabled' too); Arsenal locks are ignored there (§1.1: a mission may use a turret the player has not bought).
import { MISSIONS } from '../../sim/data/missions';
import { TURRETS, TURRET_TYPES } from '../../sim/data/turrets';
import type { TurretType } from '../../sim/types';
import { CONTENT_UNLOCKS } from '../arsenal';
import type { AppContext, Feature } from '../features';
import { arsenalSlice } from '../slices/arsenal';
import { isUnlocked } from '../unlocks';

function init(ctx: AppContext): void {
  const { game, profile, params } = ctx;
  const wanted = (): TurretType[] => {
    const m = game.state.mission;
    const allow = m ? MISSIONS[m.id]?.allow : null;
    if (allow) return TURRET_TYPES.filter((tt) => !allow.includes(tt));
    if (m || params.allturrets) return [];
    return CONTENT_UNLOCKS.turrets.filter((id) => TURRETS[id].available && !isUnlocked(id, profile));
  };
  const sync = () => {
    const locked = wanted();
    const prev = game.ui.lockedTurrets;
    if (locked.length === prev.size && locked.every((t) => prev.has(t))) return;
    game.ui.lockedTurrets = new Set<TurretType>(locked);
  };
  sync();
  arsenalSlice(profile).subscribe(sync);
  ctx.bus.on('unlock', sync);
  ctx.bus.on('run_start', sync);
  // a mission can be entered without run_start (the menu state built from a layer, playback): follow the state
  let seen = game.state;
  ctx.onFrame(() => { if (game.state !== seen) { seen = game.state; sync(); } });
}

export default { id: 'turret-unlocks', order: 140, init } satisfies Feature;
