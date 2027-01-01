// Steam adapter (ST-0 stub, docs/tech/STEAM.md §2.2; ST-A owns and completes it). Wraps `window.sunscarDesktop`,
// which the Electron preload injects. Without the bridge (a steam build opened in a browser) it behaves like 'none'
// with the desktop capabilities. Only reachable in `vite build --mode steam`; tree-shaken from every other build.
import { desktopBridge } from '../desktop/bridge';
import type { PortalAdapter } from './types';

/** Feat id → Steam achievement API name (`untouched` → `FEAT_UNTOUCHED`). */
export const achievementApiName = (featId: string): string => `FEAT_${featId.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;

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
      call(() => desktopBridge()?.steam.onOverlay(cb));
      call(() => desktopBridge()?.app.onFocusLost(cb));
    },
    unlockAchievement(id) { call(() => desktopBridge()?.steam.unlock(achievementApiName(id))); },
    quit() { call(() => desktopBridge()?.app.quit()); },
  };
}
