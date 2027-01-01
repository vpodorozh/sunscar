// Steam adapter (docs/tech/STEAM.md §2.2; ST-0 stub, completed by ST-A). Wraps `window.sunscarDesktop`, which the
// Electron preload injects. Without the bridge (a steam build opened in a browser) it behaves like 'none' with the
// desktop capabilities. Only reachable in `vite build --mode steam`; tree-shaken from every other build.
import { desktopBridge } from '../desktop/bridge';
import type { PortalAdapter } from './types';

/** Feat id → Steam achievement API name (`untouched` → `FEAT_UNTOUCHED`). */
export const achievementApiName = (featId: string): string => `FEAT_${featId.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;

export type HoldSource = 'overlay' | 'focus';

/**
 * Two sources can hold the game paused: the Steam overlay and window focus loss. Reports `true` when the first source
 * takes hold and `false` only once neither holds (closing the overlay while the window is still unfocused keeps the
 * pause). Repeated reports from one source are ignored.
 */
export function createPauseHold(emit: (paused: boolean) => void): (source: HoldSource, held: boolean) => void {
  const held = new Set<HoldSource>();
  return (source, on) => {
    const before = held.size > 0;
    if (on) held.add(source);
    else held.delete(source);
    const after = held.size > 0;
    if (after !== before) emit(after);
  };
}

export function createSteam(): PortalAdapter {
  const call = (fn: () => unknown) => {
    try {
      const r = fn();
      if (r instanceof Promise) r.catch(() => undefined);
    } catch { /* a broken bridge must not break the game */ }
  };
  return {
    name: 'steam',
    capabilities: { share: true, installHint: false, externalLinks: true, achievements: true, quit: true, display: true },
    async init() {
      // resolves once the bridge has reported Steam state; never blocks boot on failure
      try { await desktopBridge()?.steam.available(); } catch { /* ignore */ }
    },
    gameplayStart() { call(() => desktopBridge()?.app.setGameplay(true)); },
    gameplayStop() { call(() => desktopBridge()?.app.setGameplay(false)); },
    happyMoment() {},
    muteChanged() {},
    openLink(url) { call(() => desktopBridge()?.app.openExternal(url)); },
    onHostMute() {},
    onHostPause(cb) {
      const hold = createPauseHold(cb);
      call(() => desktopBridge()?.steam.onOverlay((open) => hold('overlay', open)));
      call(() => desktopBridge()?.app.onFocusLost((lost) => hold('focus', lost)));
    },
    unlockAchievement(id) { call(() => desktopBridge()?.steam.unlock(achievementApiName(id))); },
    quit() { call(() => desktopBridge()?.app.quit()); },
  };
}
