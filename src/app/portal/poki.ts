// Poki HTML5 SDK (https://developers.poki.com/guide/sdk-html5). The script tag is injected by scripts/vite-portal.ts
// in `--mode poki` builds only. The SDK global is touched only inside methods. The current guide documents no happy
// moment, host mute or host pause calls, so those are no-ops.
import { portalCapabilities, sdkQueue } from './none';
import type { PortalAdapter } from './types';

interface PokiSdk {
  init(): Promise<void>;
  gameLoadingFinished(): void;
  gameplayStart(): void;
  gameplayStop(): void;
}

const sdk = (): PokiSdk | undefined => (globalThis as { PokiSDK?: PokiSdk }).PokiSDK;

export function createPoki(): PortalAdapter {
  const q = sdkQueue();
  return {
    name: 'poki',
    capabilities: portalCapabilities(),
    async init() {
      const s = sdk();
      if (!s) return;
      // a rejected init (ad blocker) still loads the game and keeps reporting, as the guide asks
      try { await s.init(); } catch { /* ignore */ }
      q.open(() => s.gameLoadingFinished());
    },
    gameplayStart() { q.call(() => sdk()!.gameplayStart()); },
    gameplayStop() { q.call(() => sdk()!.gameplayStop()); },
    happyMoment() {},
    muteChanged() {},
    openLink() {},
    onHostMute() {},
    onHostPause() {},
    unlockAchievement() {},
    quit() {},
  };
}
