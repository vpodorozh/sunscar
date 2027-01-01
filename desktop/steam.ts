// SteamBridge (docs/tech/STEAM.md §2.1 / §2.4 / D3; ST-0 skeleton, completed by ST-A). Every Steamworks call in the
// app goes through this file, so swapping `steamworks-ffi-node` for another binding touches nothing else.
// Three implementations: real (FFI), none (Steam absent: every call a no-op, the game runs with local saves) and fake
// (`SUNSCAR_FAKE_STEAM=1`: records calls as JSON lines for e2e). `withRetryQueue` wraps any of them with a persisted
// queue of unlocks made while Steam was unavailable (or failed), flushed after the next successful init.
import { appendFileSync, closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';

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
  /** `unlockAchievement` calls SetAchievement and then StoreStats itself (checked in 0.13.1's source). */
  achievements: { unlockAchievement(name: string): Promise<boolean>; isAchievementUnlocked(name: string): Promise<boolean> };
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
      try {
        // already set (earlier session, other machine): skip the StoreStats round trip
        if (await sdk.achievements.isAchievementUnlocked(name)) return true;
        return await sdk.achievements.unlockAchievement(name);
      } catch { return false; }
    },
    onOverlay(cb) {
      try { sdk.overlay.onGameOverlayActivated((e) => cb(!!e.active)); } catch { /* no overlay callback */ }
    },
    runCallbacks() { try { sdk.runCallbacks(); } catch { /* ignore */ } },
    shutdown() { try { sdk.shutdown(); } catch { /* ignore */ } },
  };
}

/** Achievement API names as main validates them (`achievementApiName` in src/app/portal/steam.ts). */
export const API_NAME = /^[A-Z0-9_]{1,64}$/;
/** More than the 35 feats, so later additions fit; a bound so a broken renderer cannot grow the file. */
const MAX_PENDING = 256;

export interface PendingQueue {
  list(): string[];
  add(name: string): void;
  remove(name: string): void;
}

/** Persisted set of API names (`<userData>/achievements-pending.json`), written atomically on every change. */
export function createPendingQueue(file: string): PendingQueue {
  let names: string[] = [];
  try {
    const v = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    if (Array.isArray(v)) names = [...new Set(v.filter((n): n is string => typeof n === 'string' && API_NAME.test(n)))].slice(0, MAX_PENDING);
  } catch { /* absent or corrupt: start empty */ }
  const save = () => {
    try {
      mkdirSync(dirname(file), { recursive: true });
      const tmp = `${file}.tmp`;
      const fd = openSync(tmp, 'w');
      try { writeSync(fd, JSON.stringify(names)); fsyncSync(fd); } finally { closeSync(fd); }
      renameSync(tmp, file);
    } catch { /* kept in memory for this session */ }
  };
  return {
    list: () => [...names],
    add(name) {
      if (!API_NAME.test(name) || names.includes(name) || names.length >= MAX_PENDING) return;
      names.push(name);
      save();
    },
    remove(name) {
      const i = names.indexOf(name);
      if (i < 0) return;
      names.splice(i, 1);
      save();
    },
  };
}

export interface QueuedBridge extends SteamBridge {
  /** Send every queued unlock now (done once after init; exposed for tests). */
  flush(): Promise<void>;
}

/**
 * Unlocks go to Steam when it is available; otherwise, or when the call fails, they are queued on disk and sent after
 * the next init. `unlock` resolves true when set or queued. Names already set this session are not sent again (the
 * renderer re-sends every stored feat at boot and after a profile import).
 */
export function withRetryQueue(b: SteamBridge, queue: PendingQueue, log: (m: string) => void): QueuedBridge {
  const done = new Set<string>();
  const send = async (name: string): Promise<boolean> => {
    if (done.has(name)) return true;
    if (!b.available) { queue.add(name); return true; }
    let ok = false;
    try { ok = await b.unlock(name); } catch { ok = false; }
    if (ok) { done.add(name); queue.remove(name); } else { queue.add(name); log(`steam: unlock ${name} failed, queued`); }
    return true;
  };
  const flush = async () => {
    if (!b.available) return;
    for (const name of queue.list()) await send(name);
  };
  return {
    get kind() { return b.kind; },
    get available() { return b.available; },
    get isDeck() { return b.isDeck; },
    get reason() { return b.reason; },
    unlock: (name) => (API_NAME.test(name) ? send(name) : Promise.resolve(false)),
    onOverlay: (cb) => b.onOverlay(cb),
    runCallbacks: () => b.runCallbacks(),
    shutdown: () => b.shutdown(),
    flush,
  };
}
