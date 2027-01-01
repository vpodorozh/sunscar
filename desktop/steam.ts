// SteamBridge (ST-0 skeleton, docs/tech/STEAM.md §2.1 / D3; ST-A owns and completes it). Every Steamworks call in the
// app goes through this file, so swapping `steamworks-ffi-node` for another binding touches nothing else.
// Three implementations: real (FFI), none (Steam absent: every call a no-op, the game runs with local saves) and fake
// (`SUNSCAR_FAKE_STEAM=1`: records calls as JSON lines for e2e).
import { appendFileSync } from 'node:fs';

export interface SteamBridge {
  readonly kind: 'real' | 'none' | 'fake';
  readonly available: boolean;
  readonly isDeck: boolean;
  /** Why the real bridge is not available ('' when it is). */
  readonly reason: string;
  /** Set + store one achievement by API name. False when Steam is not available or the call failed. */
  unlock(apiName: string): Promise<boolean>;
  onOverlay(cb: (open: boolean) => void): void;
  runCallbacks(): void;
  shutdown(): void;
}

export interface SteamOptions {
  appId: number;
  /** Directory holding `redistributable_bin/<os>/…` from the Steamworks SDK (untracked `steam/sdk`). */
  sdkPath: string;
  /** Packaged build: ask Steam to relaunch the game when started outside Steam. */
  packaged: boolean;
  /** `SUNSCAR_FAKE_STEAM=1` → path of the JSON-lines call log. */
  fakeLog: string | null;
  log(msg: string): void;
  /** Steam wants to relaunch through the client: quit now. */
  onRestartRequired(): void;
}

const envDeck = () => process.env.SteamDeck === '1';

export function noneBridge(reason: string): SteamBridge {
  return {
    kind: 'none', available: false, isDeck: envDeck(), reason,
    unlock: async () => false,
    onOverlay() {},
    runCallbacks() {},
    shutdown() {},
  };
}

export function fakeBridge(file: string): SteamBridge {
  const rec = (call: string, args: unknown[] = []) => {
    try { appendFileSync(file, `${JSON.stringify({ t: Date.now(), call, args })}\n`); } catch { /* test log only */ }
  };
  rec('init', [480]);
  return {
    kind: 'fake', available: true, isDeck: envDeck(), reason: '',
    unlock: async (name) => { rec('unlock', [name]); return true; },
    onOverlay() { rec('onOverlay'); },
    runCallbacks() {},
    shutdown() { rec('shutdown'); },
  };
}

/** The subset of steamworks-ffi-node 0.13 this file uses (kept local so a binding swap stays in this file). */
interface SteamSdk {
  setLogger(l: { debug(m: string): void; info(m: string): void; warn(m: string): void; error(m: string): void } | null): void;
  setSdkPath(p: string): void;
  restartAppIfNecessary(appId: number): boolean;
  init(o: { appId: number }): boolean;
  runCallbacks(): void;
  shutdown(): void;
  achievements: { unlockAchievement(name: string): Promise<boolean> };
  overlay: { onGameOverlayActivated(h: (e: { active: boolean }) => void): () => void };
  utils: { isRunningOnSteamHardware(): number };
}

export function createSteamBridge(o: SteamOptions): SteamBridge {
  if (o.fakeLog) return fakeBridge(o.fakeLog);
  let sdk: SteamSdk;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('steamworks-ffi-node') as { default?: { getInstance(): SteamSdk }; SteamworksSDK?: { getInstance(): SteamSdk } };
    sdk = (mod.default ?? mod.SteamworksSDK)!.getInstance();
  } catch (err) {
    o.log(`steam: binding failed to load: ${String(err)}`);
    return noneBridge('binding');
  }
  try {
    const sink = (m: string) => o.log(`steam: ${m}`);
    sdk.setLogger({ debug() {}, info: sink, warn: sink, error: sink });
    sdk.setSdkPath(o.sdkPath);
    if (o.packaged && sdk.restartAppIfNecessary(o.appId)) {
      o.onRestartRequired();
      return noneBridge('restart');
    }
    if (!sdk.init({ appId: o.appId })) return noneBridge('init'); // Steam not running, not logged in, or no SDK library
  } catch (err) {
    o.log(`steam: init threw: ${String(err)}`);
    return noneBridge('init');
  }
  let deck = envDeck();
  try { deck ||= sdk.utils.isRunningOnSteamHardware() === 1; } catch { /* older client */ }
  return {
    kind: 'real', available: true, isDeck: deck, reason: '',
    async unlock(name) {
      try { return await sdk.achievements.unlockAchievement(name); } catch { return false; }
    },
    onOverlay(cb) {
      try { sdk.overlay.onGameOverlayActivated((e) => cb(!!e.active)); } catch { /* no overlay callback */ }
    },
    runCallbacks() { try { sdk.runCallbacks(); } catch { /* ignore */ } },
    shutdown() { try { sdk.shutdown(); } catch { /* ignore */ } },
  };
}
