// Portal wiring (roadmap 4.1, PHASE4 P4-A): reports gameplay state and happy moments to the portal adapter and the
// bus, and applies the host's mute / pause requests. Runs in every build; with the 'none' adapter the calls are no-ops.
import { matchLocale } from '../../ui/i18n';
import { localeSlice } from '../slices/locale';
import { computeScore } from '../../sim/score';
import type { Phase } from '../../sim/types';
import type { AppContext, Feature } from '../features';
import { portal, type PortalAdapter } from '../portal';
import { defineBests, runKey } from './bests';

export function gameplayActive(phase: Phase, paused: boolean, drafting: boolean, inputSeen: boolean): boolean {
  return (phase === 'countdown' || phase === 'playing') && !paused && !drafting && inputSeen;
}

/** Edge detector: `start` and `stop` strictly alternate, beginning with `start`. */
export function createGameplayTracker(start: () => void, stop: () => void): (active: boolean) => void {
  let on = false;
  return (active) => {
    if (active === on) return;
    on = active;
    (active ? start : stop)();
  };
}

/** Host mute overrides the player's choice and gives it back when lifted. `sync` runs every frame. */
export function createHostMute(get: () => boolean, set: (muted: boolean) => void): { host(muted: boolean): void; sync(): void } {
  let forced = false;
  let own = false;
  return {
    host(muted) {
      if (muted === forced) return;
      forced = muted;
      if (muted) own = get();
      set(muted || own);
    },
    sync() {
      if (!forced || get()) return;
      own = false; // the player switched sound on while the host mutes: remember it, stay muted
      set(true);
    },
  };
}

export function init(ctx: AppContext, adapter: PortalAdapter = portal): void {
  const { game, bus } = ctx;
  const bests = defineBests(ctx);
  let inputSeen = false;
  let happy = false;
  let pausedByHost = false;

  const track = createGameplayTracker(
    () => { adapter.gameplayStart(); bus.emit({ e: 'gameplay_start' }); },
    () => { adapter.gameplayStop(); bus.emit({ e: 'gameplay_stop' }); },
  );
  const update = () => track(gameplayActive(game.state.phase, game.loop.paused, !!game.state.draft, inputSeen));

  const happyMoment = () => {
    if (happy) return;
    happy = true;
    adapter.happyMoment();
    bus.emit({ e: 'happy_moment' });
  };

  const onInput = () => { inputSeen = true; };
  window.addEventListener('pointerdown', onInput, true);
  window.addEventListener('keydown', onInput, true);
  // no frames run in a hidden tab, so report the background pause (main.ts) right away
  document.addEventListener('visibilitychange', update);

  bus.on('run_start', () => { inputSeen = false; happy = false; });
  bus.on('medal_awarded', happyMoment);
  // order 50: runs before features/bests.ts stores the new score
  bus.on('run_end', (e) => {
    update();
    const best = bests.get()[runKey(e.state.config)]?.score;
    if (e.won || (best !== undefined && computeScore(e.state).score > best)) happyMoment();
  });

  const mute = createHostMute(() => game.ui.muted, (m) => { game.ui.muted = m; ctx.audio.setMuted(m); });
  let reported: boolean | null = null;
  adapter.onHostMute((m) => mute.host(m));
  adapter.onHostPause((paused) => {
    if (paused) {
      const ph = game.state.phase;
      if (game.loop.paused || (ph !== 'countdown' && ph !== 'playing')) return;
      pausedByHost = true;
      game.pause(true);
    } else if (pausedByHost) {
      pausedByHost = false;
      game.pause(false);
    }
    update();
  });

  ctx.onFrame(() => {
    mute.sync();
    if (game.ui.muted !== reported) adapter.muteChanged((reported = game.ui.muted));
    if (!game.loop.paused) pausedByHost = false;
    update();
  });

  // the SDK reports its locale only after init: remembered for the next load (the settings override still wins)
  void adapter.init().then(() => {
    const host = matchLocale(adapter.locale?.());
    const slice = localeSlice(ctx.profile);
    if (host && slice.get().portal !== host) slice.update((d) => { d.portal = host; });
  });
}

export default { id: 'portal', order: 50, init: (ctx) => init(ctx) } satisfies Feature;
