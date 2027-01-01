// Arsenal-locked turrets (P3-0): phase-3 turrets stay off the build bar and their hotkeys until bought. Writes
// UiState.lockedTurrets (read by Hud and input); the sim is unaware (the bot plays every `available` turret).
// `?allturrets` (layout tests) shows every card regardless.
import { TURRETS } from '../../sim/data/turrets';
import type { TurretType } from '../../sim/types';
import { CONTENT_UNLOCKS } from '../arsenal';
import type { AppContext, Feature } from '../features';
import { arsenalSlice } from '../slices/arsenal';
import { isUnlocked } from '../unlocks';

function init(ctx: AppContext): void {
  const { game, profile, params } = ctx;
  const sync = () => {
    if (params.allturrets) { game.ui.lockedTurrets = new Set(); return; }
    const locked = CONTENT_UNLOCKS.turrets.filter((id) => TURRETS[id].available && !isUnlocked(id, profile));
    const prev = game.ui.lockedTurrets;
    if (locked.length === prev.size && locked.every((t) => prev.has(t))) return;
    game.ui.lockedTurrets = new Set<TurretType>(locked);
  };
  sync();
  arsenalSlice(profile).subscribe(sync);
  ctx.bus.on('unlock', sync);
}

export default { id: 'turret-unlocks', order: 140, init } satisfies Feature;
