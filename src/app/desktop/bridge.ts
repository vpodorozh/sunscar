// Renderer-facing desktop bridge (ST-0 contract, docs/tech/STEAM.md §2.2). The Electron preload (desktop/preload.ts)
// exposes an object of this shape as `window.sunscarDesktop`, and a synchronous store as `globalThis.__sunscarStore`
// (src/app/storage.ts). Types only, plus a guarded getter; browsers never have the global.
import type { PadSnapshot } from '../pad/types';

export type DisplayMode = 'fullscreen' | 'windowed';
export interface DisplayConfig { mode: DisplayMode; width: number; height: number }

/** Known before the renderer boots (read synchronously by the preload), so device detection can use it. */
export interface DesktopBoot {
  /** `SteamDeck=1` in the environment or Steam reports Deck hardware. */
  isDeck: boolean;
  /** Steam initialised. */
  steam: boolean;
  /** `process.platform` of the shell ('win32' | 'darwin' | 'linux'). */
  platform: string;
}

export interface DesktopBridge {
  boot: DesktopBoot;
  /** Synchronous key/value store backed by `<userData>/save/profile.json` (same shape as the web storage API). */
  storage: {
    /** Every stored key at preload time. */
    snapshot(): Record<string, string>;
    set(key: string, value: string): void;
    remove(key: string): void;
  };
  steam: {
    /** Steam initialised in the main process (false when Steam is not running or the library is missing). */
    available(): Promise<boolean>;
    isDeck(): Promise<boolean>;
    /** Steam API name (`FEAT_UNTOUCHED`). Resolves true when set and stored (or queued for the next connection). */
    unlock(apiName: string): Promise<boolean>;
    /** Steam overlay opened (true) / closed (false). */
    onOverlay(cb: (open: boolean) => void): void;
  };
  display: {
    get(): Promise<DisplayConfig>;
    set(c: DisplayConfig): Promise<DisplayConfig>;
    /** Window sizes offered in windowed mode (the primary display's native size last). */
    list(): Promise<{ width: number; height: number }[]>;
  };
  /** Windows XInput fallback (D6): snapshot per poll, null when the pad disconnects. Never fires elsewhere. */
  pad: { onXInput(cb: (s: PadSnapshot | null) => void): void };
  app: {
    quit(): void;
    openExternal(url: string): void;
    version(): Promise<string>;
    /** Power-save blocker on during gameplay (ST-A wires it from `gameplayStart` / `gameplayStop`). */
    setGameplay(active: boolean): void;
    /** Window blur / minimise (true) and restore (false). */
    onFocusLost(cb: (lost: boolean) => void): void;
  };
}

/** The bridge when running inside the desktop shell, otherwise undefined. */
export function desktopBridge(): DesktopBridge | undefined {
  return (globalThis as { sunscarDesktop?: DesktopBridge }).sunscarDesktop;
}
