// CrazyGames HTML5 SDK v3 (https://docs.crazygames.com/sdk/intro/ and /sdk/game/). The script tag is injected by
// scripts/vite-portal.ts in `--mode crazygames` builds only. The SDK global is touched only inside methods.
import { portalCapabilities, sdkQueue } from './none';
import type { PortalAdapter } from './types';

interface Settings { muteAudio?: boolean }
interface CrazySdk {
  init(): Promise<void>;
  user?: { systemInfo?: { locale?: string } };
  game: {
    gameplayStart(): void;
    gameplayStop(): void;
    loadingStart(): void;
    loadingStop(): void;
    happytime(): void;
    settings?: Settings;
    addSettingsChangeListener(fn: (s: Settings) => void): void;
  };
}

const sdk = (): CrazySdk | undefined => (globalThis as { CrazyGames?: { SDK?: CrazySdk } }).CrazyGames?.SDK;

export function createCrazyGames(): PortalAdapter {
  const q = sdkQueue();
  const muteListeners: ((muted: boolean) => void)[] = [];
  let hostMuted = false;
  const applySettings = (s: Settings | undefined) => {
    const muted = !!s?.muteAudio;
    if (muted === hostMuted) return;
    hostMuted = muted;
    for (const cb of muteListeners) cb(muted);
  };

  return {
    name: 'crazygames',
    capabilities: portalCapabilities(),
    async init() {
      try {
        const s = sdk();
        if (!s) return;
        await s.init();
        q.open(() => s.game.loadingStart(), () => s.game.loadingStop());
        q.call(() => s.game.addSettingsChangeListener(applySettings));
        q.call(() => applySettings(s.game.settings));
      } catch { /* behave like 'none' */ }
    },
    gameplayStart() { q.call(() => sdk()!.game.gameplayStart()); },
    gameplayStop() { q.call(() => sdk()!.game.gameplayStop()); },
    happyMoment() { q.call(() => sdk()!.game.happytime()); },
    locale() { try { return sdk()?.user?.systemInfo?.locale; } catch { return undefined; } },
    muteChanged() {},
    openLink() {},
    onHostMute(cb) {
      muteListeners.push(cb);
      if (hostMuted) cb(true);
    },
    onHostPause() {}, // the SDK has no pause signal outside ad breaks, and the game requests no ads
    unlockAchievement() {},
    quit() {},
  };
}
