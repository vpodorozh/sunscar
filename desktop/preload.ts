// Preload (ST-0 skeleton, docs/tech/STEAM.md §2.2; ST-A owns it). Runs sandboxed with context isolation: exposes
// `window.sunscarDesktop` (DesktopBridge) and the synchronous `__sunscarStore` that src/app/storage.ts prefers over
// localStorage. The store snapshot is read once, synchronously, so getItem stays synchronous for the profile.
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
