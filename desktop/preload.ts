// Preload (docs/tech/STEAM.md §2.2; ST-0 skeleton, completed by ST-A). Runs sandboxed with context isolation: exposes
// `window.sunscarDesktop` (DesktopBridge) and the synchronous `__sunscarStore` that src/app/storage.ts prefers over
// localStorage. The store snapshot is read once, synchronously, so getItem stays synchronous for the profile.
// Also: DOM events for the renderer (`sunscar:flush` before the app closes, acknowledged to main once listeners ran;
// `sunscar:display` after a display change) and the WebGL probe that sends main to the error page (src/main.ts is
// frozen, so the failure is detected here, where DOM access is allowed).
import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopBoot, DesktopBridge, DisplayConfig } from '../src/app/desktop/bridge';
import type { PadSnapshot } from '../src/app/pad/types';

let snapshot: Record<string, string> = {};
try { snapshot = ipcRenderer.sendSync('store:snapshot') ?? {}; } catch { /* main not ready: start empty */ }
const mem = new Map(Object.entries(snapshot));
let boot: DesktopBoot = { isDeck: false, steam: false, platform: 'unknown' };
try { boot = { ...boot, ...ipcRenderer.sendSync('app:boot') }; } catch { /* keep defaults */ }

contextBridge.exposeInMainWorld('__sunscarStore', {
  getItem: (k: string) => (mem.has(String(k)) ? mem.get(String(k))! : null),
  setItem: (k: string, v: string) => { mem.set(String(k), String(v)); ipcRenderer.send('store:set', String(k), String(v)); },
  removeItem: (k: string) => { mem.delete(String(k)); ipcRenderer.send('store:remove', String(k)); },
});

const bridge: DesktopBridge = {
  boot,
  storage: {
    snapshot: () => Object.fromEntries(mem),
    set: (k, v) => { mem.set(k, v); ipcRenderer.send('store:set', k, v); },
    remove: (k) => { mem.delete(k); ipcRenderer.send('store:remove', k); },
  },
  steam: {
    available: () => ipcRenderer.invoke('steam:available'),
    isDeck: () => ipcRenderer.invoke('steam:isDeck'),
    unlock: (apiName) => ipcRenderer.invoke('steam:unlock', String(apiName)),
    onOverlay: (cb) => { ipcRenderer.on('steam:overlay', (_e, open: boolean) => cb(!!open)); },
  },
  display: {
    get: () => ipcRenderer.invoke('display:get'),
    set: (c: DisplayConfig) => ipcRenderer.invoke('display:set', c),
    list: () => ipcRenderer.invoke('display:list'),
  },
  pad: { onXInput: (cb) => { ipcRenderer.on('pad:xinput', (_e, s: PadSnapshot | null) => cb(s)); } },
  app: {
    quit: () => ipcRenderer.send('app:quit'),
    openExternal: (url) => ipcRenderer.send('app:openExternal', String(url)),
    version: () => ipcRenderer.invoke('app:version'),
    setGameplay: (active) => ipcRenderer.send('app:gameplay', !!active),
    onFocusLost: (cb) => { ipcRenderer.on('app:focus-lost', (_e, lost: boolean) => cb(!!lost)); },
  },
};

contextBridge.exposeInMainWorld('sunscarDesktop', bridge);

// main asks for the debounced profile before closing: features/desktop.ts flushes on this event (its store:set
// messages go out first on the same IPC channel), then main gets the ack
ipcRenderer.on('app:flush', () => {
  try { window.dispatchEvent(new Event('sunscar:flush')); } catch { /* ack anyway */ }
  ipcRenderer.send('app:flushed');
});
ipcRenderer.on('display:changed', (_e, d: DisplayConfig) => {
  try { window.dispatchEvent(new CustomEvent('sunscar:display', { detail: { mode: d?.mode, width: d?.width, height: d?.height } })); } catch { /* ignore */ }
});

/** The game cannot run without WebGL 2 (three r188): probe once, before the game's own uncaught renderer failure. */
function probeWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch { return false; }
}
if (!location.pathname.startsWith('/__sunscar/')) {
  window.addEventListener('DOMContentLoaded', () => { if (!probeWebGL()) ipcRenderer.send('app:webgl-failed'); }, { once: true });
}
