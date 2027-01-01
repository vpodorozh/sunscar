// Electron main (docs/tech/STEAM.md §2.1; ST-0 skeleton, completed by ST-A). Serves dist-steam from app://sunscar/,
// wires the preload IPC, the save file store (Steam Auto-Cloud directory), the Steam bridge with its achievement retry
// queue, the display config (machine.json, desktop/window.ts), the Windows XInput fallback and the error page.
// Steam absent → the game still runs with local saves.
//
// Environment: SUNSCAR_DEV=1 (devtools, logs), SUNSCAR_FAKE_STEAM=1 (+ SUNSCAR_FAKE_STEAM_LOG=<file>) recording
// bridge, SUNSCAR_USER_DATA=<dir> (isolated profile for tests), SUNSCAR_HIDDEN=1 (never show the window; e2e),
// SUNSCAR_QUERY=<?query> (unpackaged or dev only: appended to the start URL, e.g. `?test&mute`),
// SUNSCAR_STEAM_APPID=<n> (overrides steam/steam.local.json and desktop/steam_appid.txt), SUNSCAR_FORCE_ERROR=webgl|crash
// (unpackaged or dev only: show the error page at boot). `--safe-gpu` drops in-process-gpu (loses the overlay).
import { Menu, app, ipcMain, net, powerSaveBlocker, protocol, session, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { readFileSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ERROR_PATH, errorKind, errorPageHtml, type ErrorKind } from './errorPage';
import { createSaveStore, type SaveStore } from './saveStore';
import { API_NAME, createPendingQueue, createSteamBridge, noneBridge, withRetryQueue, type QueuedBridge } from './steam';
import { createGameWindow, type GameWindow } from './window';
import { startXInput, type XInputPoller } from './xinput';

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
 * AppID (D12): the real AppID is one line of config, `{ "appId": n }` in untracked steam/steam.local.json (development)
 * or the generated resources/steam.json (packaged). Order: env, then `resources/steam.json` `{ "appId": n }` (packaged; written by ST-D's package step), then untracked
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

/** app://sunscar/<path> → a file under dist-steam (or the built-in error page); anything else 404 / 403. */
async function serve(req: Request): Promise<Response> {
  const url = new URL(req.url);
  if (url.host !== 'sunscar') return new Response('not found', { status: 404 });
  if (url.pathname === ERROR_PATH) {
    return new Response(errorPageHtml(errorKind(url.searchParams.get('kind')), app.getLocale()), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
  const root = webRoot();
  const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const file = normalize(join(root, rel));
  if (!file.startsWith(root + sep)) return new Response('forbidden', { status: 403 });
  try { return await net.fetch(pathToFileURL(file).toString()); } catch { return new Response('not found', { status: 404 }); }
}

const fromApp = (e: IpcMainEvent | IpcMainInvokeEvent) => (e.senderFrame?.url ?? '').startsWith(`${ORIGIN}/`);

const DEV_ONLY = !app.isPackaged || DEV;

let gw: GameWindow | null = null;
let store: SaveStore | null = null;
let steam: QueuedBridge = withRetryQueue(noneBridge('not started'), { list: () => [], add() {}, remove() {} }, log);
let blocker: number | null = null;
let xinput: XInputPoller | null = null;
let errorShown = false;
/** before-quit already flushed the renderer: window close handlers let go at once. */
let quitFlushed = false;
let crashes = 0;

const win = () => (gw && !gw.win.isDestroyed() ? gw.win : null);
const send = (channel: string, ...args: unknown[]) => { const w = win(); if (w && !w.webContents.isDestroyed()) w.webContents.send(channel, ...args); };

function showError(kind: ErrorKind): void {
  const w = win();
  if (!w || errorShown) return;
  errorShown = true;
  log(`error page: ${kind}`);
  setGameplay(false);
  void w.loadURL(`${ORIGIN}${ERROR_PATH}?kind=${kind}`);
}

function setGameplay(on: boolean): void {
  if (on && blocker === null) blocker = powerSaveBlocker.start('prevent-display-sleep');
  else if (!on && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; }
}

/**
 * Ask the renderer to write its debounced profile now and wait for the ack (the store:set messages it sends arrive
 * first on the same channel), then flush the file. Bounded, so a hung renderer never blocks quitting.
 */
function flushAll(timeoutMs = 1000): Promise<void> {
  return new Promise((resolve) => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      ipcMain.removeListener('app:flushed', onAck);
      try { store?.flush(); } catch { /* best effort */ }
      resolve();
    };
    const onAck = (e: IpcMainEvent) => { if (fromApp(e)) done(); };
    const timer = setTimeout(done, errorShown || !win() ? 0 : timeoutMs);
    ipcMain.on('app:flushed', onAck);
    send('app:flush');
  });
}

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
    fromApp(e) && typeof name === 'string' && API_NAME.test(name) ? steam.unlock(name) : false);
  ipcMain.handle('display:get', (e) => (fromApp(e) && gw ? gw.display() : null));
  ipcMain.handle('display:set', (e, c: unknown) => (fromApp(e) && gw ? gw.setDisplay(c) : null));
  ipcMain.handle('display:list', (e) => (fromApp(e) && gw ? gw.sizes() : []));
  ipcMain.handle('app:version', () => app.getVersion());
  ipcMain.on('app:quit', (e) => { if (fromApp(e)) app.quit(); });
  ipcMain.on('app:openExternal', (e, url: unknown) => {
    if (fromApp(e) && typeof url === 'string' && /^https:\/\/[^\s]+$/.test(url)) void shell.openExternal(url);
  });
  ipcMain.on('app:gameplay', (e, on: unknown) => { if (fromApp(e)) setGameplay(!!on); });
  ipcMain.on('app:webgl-failed', (e) => { if (fromApp(e)) showError('webgl'); });
}

function createWindow(): void {
  gw = createGameWindow({
    preload: join(__dirname, 'preload.cjs'),
    machineFile: join(app.getPath('userData'), 'machine.json'),
    hidden: HIDDEN,
    dev: DEV,
    forceFullscreen: steam.isDeck,
    onDisplayChanged: (d) => send('display:changed', d),
  });
  const w = gw.win;
  const wc = w.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith(`${ORIGIN}/`)) e.preventDefault(); });
  const lost = (v: boolean) => () => send('app:focus-lost', v);
  w.on('blur', lost(true));
  w.on('minimize', lost(true));
  w.on('focus', lost(false));
  w.on('restore', lost(false));
  // renderer crash: reload once, then the error page (§4)
  wc.on('render-process-gone', (_e, d) => {
    log(`renderer gone: ${d.reason}`);
    if (d.reason === 'clean-exit' || errorShown) return;
    crashes += 1;
    if (crashes === 1) wc.reload();
    else showError('crash');
  });
  // closing the window writes the renderer's pending profile first
  let closing = false;
  w.on('close', (e) => {
    if (closing || quitFlushed) return;
    e.preventDefault();
    closing = true;
    void flushAll().then(() => { if (!w.isDestroyed()) w.destroy(); });
  });
  w.on('closed', () => { gw = null; });
  if (process.platform === 'win32') xinput = startXInput((s) => send('pad:xinput', s), () => !!win()?.isFocused(), log);
  const forced = DEV_ONLY ? process.env.SUNSCAR_FORCE_ERROR : undefined;
  if (forced === 'webgl' || forced === 'crash') { showError(forced); return; }
  const query = DEV_ONLY && process.env.SUNSCAR_QUERY ? process.env.SUNSCAR_QUERY.replace(/^\??/, '?') : '';
  void w.loadURL(`${ORIGIN}/index.html${query}`);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { const w = win(); if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu', submenu: [{ role: 'quit' }] }]) : null);
    protocol.handle('app', serve);
    // the game needs the clipboard (profile COPY CODE / PASTE) and fullscreen; nothing else is granted
    const allowed = new Set(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'pointerLock']);
    const ses = session.defaultSession;
    ses.setPermissionRequestHandler((wc, perm, cb) => cb(allowed.has(perm) && wc.getURL().startsWith(`${ORIGIN}/`)));
    ses.setPermissionCheckHandler((_wc, perm, origin) => allowed.has(perm) && origin.startsWith(ORIGIN));
    const userData = app.getPath('userData');
    store = createSaveStore(join(userData, 'save'));
    const fake = process.env.SUNSCAR_FAKE_STEAM === '1';
    const bridge = createSteamBridge({
      appId: appId(),
      sdkPath: app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'steam', 'sdk'),
      packaged: app.isPackaged,
      fakeLog: fake ? process.env.SUNSCAR_FAKE_STEAM_LOG || join(userData, 'fake-steam.jsonl') : null,
      log,
      onRestartRequired: () => app.exit(0),
    });
    steam = withRetryQueue(bridge, createPendingQueue(join(userData, 'achievements-pending.json')), log);
    log(`steam: ${steam.kind} available=${steam.available} deck=${steam.isDeck}${steam.reason ? ` reason=${steam.reason}` : ''}`);
    steam.onOverlay((open) => send('steam:overlay', open));
    void steam.flush();
    const pump = setInterval(() => steam.runCallbacks(), 100);
    app.on('will-quit', () => { clearInterval(pump); xinput?.stop(); steam.shutdown(); });
    wireIpc();
    createWindow();
  });
  // Cmd+Q, app:quit, OS shutdown: flush the renderer's profile once, then quit for real
  app.on('before-quit', (e) => {
    if (quitFlushed) return;
    e.preventDefault();
    quitFlushed = true;
    void flushAll().then(() => app.quit());
  });
  app.on('window-all-closed', () => app.quit());
}
