// Electron main (ST-0 skeleton, docs/tech/STEAM.md §2.1; ST-A owns and completes it: display modes, machine.json,
// XInput, achievement retry queue, error page). Serves dist-steam from app://sunscar/, wires the preload IPC, the save
// file store and the Steam bridge. Steam absent → the game still runs with local saves.
//
// Environment: SUNSCAR_DEV=1 (devtools, logs), SUNSCAR_FAKE_STEAM=1 (+ SUNSCAR_FAKE_STEAM_LOG=<file>) recording
// bridge, SUNSCAR_USER_DATA=<dir> (isolated profile for tests), SUNSCAR_HIDDEN=1 (never show the window; e2e),
// SUNSCAR_QUERY=<?query> (unpackaged or dev only: appended to the start URL, e.g. `?test&mute`),
// SUNSCAR_STEAM_APPID=<n> (overrides steam/steam.local.json and desktop/steam_appid.txt). `--safe-gpu` drops
// in-process-gpu (loses the overlay).
import { BrowserWindow, Menu, app, ipcMain, net, powerSaveBlocker, protocol, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { readFileSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createSaveStore, type SaveStore } from './saveStore';
import { createSteamBridge, noneBridge, type SteamBridge } from './steam';

const DEV = process.env.SUNSCAR_DEV === '1';
const HIDDEN = process.env.SUNSCAR_HIDDEN === '1';
const ORIGIN = 'app://sunscar';
const log = (m: string) => { if (DEV || !app.isPackaged) console.log(`[sunscar] ${m}`); };

if (process.env.SUNSCAR_USER_DATA) app.setPath('userData', process.env.SUNSCAR_USER_DATA);

// Chromium switches, before 'ready' (§2.1)
if (!process.argv.includes('--safe-gpu')) app.commandLine.appendSwitch('in-process-gpu'); // Steam overlay hook
if (process.platform === 'win32') app.commandLine.appendSwitch('disable-direct-composition');
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);

/**
 * AppID: env, then `resources/steam.json` `{ "appId": n }` (packaged; written by ST-D's package step), then untracked
 * steam/steam.local.json, then desktop/steam_appid.txt (480, development only, never packaged).
 */
function appId(): number {
  const env = Number(process.env.SUNSCAR_STEAM_APPID);
  if (Number.isSafeInteger(env) && env > 0) return env;
  const root = app.getAppPath();
  const files = [...(app.isPackaged ? [join(process.resourcesPath, 'steam.json')] : []), join(root, 'steam', 'steam.local.json')];
  for (const f of files) {
    try {
      const n = Number((JSON.parse(readFileSync(f, 'utf8')) as { appId?: unknown }).appId);
      if (Number.isSafeInteger(n) && n > 0) return n;
    } catch { /* untracked / not generated: usually absent */ }
  }
  try {
    const n = Number(readFileSync(join(root, 'desktop', 'steam_appid.txt'), 'utf8').trim());
    if (Number.isSafeInteger(n) && n > 0) return n;
  } catch { /* not packaged */ }
  return 480;
}

const webRoot = () => join(app.getAppPath(), 'dist-steam');

/** app://sunscar/<path> → a file under dist-steam; anything else 404 / 403. */
async function serve(req: Request): Promise<Response> {
  const url = new URL(req.url);
  if (url.host !== 'sunscar') return new Response('not found', { status: 404 });
  const root = webRoot();
  const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const file = normalize(join(root, rel));
  if (!file.startsWith(root + sep)) return new Response('forbidden', { status: 403 });
  try { return await net.fetch(pathToFileURL(file).toString()); } catch { return new Response('not found', { status: 404 }); }
}

const fromApp = (e: IpcMainEvent | IpcMainInvokeEvent) => (e.senderFrame?.url ?? '').startsWith(`${ORIGIN}/`);

let win: BrowserWindow | null = null;
let store: SaveStore | null = null;
let steam: SteamBridge = noneBridge('not started');
let blocker: number | null = null;

function wireIpc(): void {
  ipcMain.on('app:boot', (e) => {
    e.returnValue = fromApp(e) ? { isDeck: steam.isDeck, steam: steam.available, platform: process.platform } : {};
  });
  ipcMain.on('store:snapshot', (e) => { e.returnValue = fromApp(e) && store ? store.snapshot() : {}; });
  ipcMain.on('store:set', (e, k: unknown, v: unknown) => { if (fromApp(e) && typeof k === 'string' && typeof v === 'string') store?.set(k, v); });
  ipcMain.on('store:remove', (e, k: unknown) => { if (fromApp(e) && typeof k === 'string') store?.remove(k); });
  ipcMain.handle('steam:available', (e) => fromApp(e) && steam.available);
  ipcMain.handle('steam:isDeck', (e) => fromApp(e) && steam.isDeck);
  ipcMain.handle('steam:unlock', (e, name: unknown) =>
    fromApp(e) && typeof name === 'string' && /^[A-Z0-9_]{1,64}$/.test(name) ? steam.unlock(name) : false);
  ipcMain.handle('display:get', () => {
    const b = win?.getBounds();
    return { mode: win?.isFullScreen() ? 'fullscreen' : 'windowed', width: b?.width ?? 1280, height: b?.height ?? 800 };
  });
  ipcMain.handle('display:set', (_e, c: unknown) => c); // ST-A: apply + machine.json
  ipcMain.handle('display:list', () => []); // ST-A
  ipcMain.handle('app:version', () => app.getVersion());
  ipcMain.on('app:quit', (e) => { if (fromApp(e)) app.quit(); });
  ipcMain.on('app:openExternal', (e, url: unknown) => {
    if (fromApp(e) && typeof url === 'string' && /^https:\/\/[^\s]+$/.test(url)) void shell.openExternal(url);
  });
  ipcMain.on('app:gameplay', (e, on: unknown) => {
    if (!fromApp(e)) return;
    if (on && blocker === null) blocker = powerSaveBlocker.start('prevent-display-sleep');
    else if (!on && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; }
  });
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 960, minHeight: 540,
    show: false, backgroundColor: '#0b0806', title: 'SUNSCAR', autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      devTools: DEV, spellcheck: false, backgroundThrottling: false,
    },
  });
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith(`${ORIGIN}/`)) e.preventDefault(); });
  wc.on('before-input-event', (e, input) => {
    // no reload / zoom accelerators
    const mod = input.control || input.meta;
    if ((mod && /^(r|=|\+|-|0)$/i.test(input.key)) || input.key === 'F5') e.preventDefault();
  });
  const lost = (v: boolean) => () => { if (!win?.isDestroyed()) wc.send('app:focus-lost', v); };
  win.on('blur', lost(true));
  win.on('minimize', lost(true));
  win.on('focus', lost(false));
  win.on('restore', lost(false));
  win.once('ready-to-show', () => { if (!HIDDEN) win?.show(); });
  win.on('closed', () => { win = null; });
  const query = (!app.isPackaged || DEV) && process.env.SUNSCAR_QUERY ? process.env.SUNSCAR_QUERY.replace(/^\??/, '?') : '';
  void win.loadURL(`${ORIGIN}/index.html${query}`);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu', submenu: [{ role: 'quit' }] }]) : null);
    protocol.handle('app', serve);
    store = createSaveStore(join(app.getPath('userData'), 'save'));
    const fake = process.env.SUNSCAR_FAKE_STEAM === '1';
    steam = createSteamBridge({
      appId: appId(),
      sdkPath: app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'steam', 'sdk'),
      packaged: app.isPackaged,
      fakeLog: fake ? process.env.SUNSCAR_FAKE_STEAM_LOG || join(app.getPath('userData'), 'fake-steam.jsonl') : null,
      log,
      onRestartRequired: () => app.exit(0),
    });
    log(`steam: ${steam.kind} available=${steam.available} deck=${steam.isDeck}${steam.reason ? ` reason=${steam.reason}` : ''}`);
    steam.onOverlay((open) => { if (win && !win.isDestroyed()) win.webContents.send('steam:overlay', open); });
    const pump = setInterval(() => steam.runCallbacks(), 100);
    app.on('will-quit', () => { clearInterval(pump); steam.shutdown(); });
    wireIpc();
    createWindow();
  });
  app.on('before-quit', () => { try { store?.flush(); } catch { /* best effort */ } });
  app.on('window-all-closed', () => app.quit());
}
