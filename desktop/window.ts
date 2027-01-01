// Game window (ST-A, docs/tech/STEAM.md §2.1 / §4): borderless fullscreen by default, windowed sizes, remembered
// bounds, Alt+Enter / F11 toggle, no reload / zoom accelerators. Display state comes from and goes to machine.json
// (desktop/machine.ts). With `hidden` (e2e) the window is never shown and the native fullscreen switch is skipped;
// the chosen mode is still tracked, reported and saved.
// macOS: native fullscreen (its own Space, animated, asynchronous) did not engage in ST-A testing when the window was
// created with `fullscreen: true` + `show: false`, nor reliably when set right after show() from a process that is not
// the frontmost app (launched by Steam or a terminal). Borderless fullscreen on macOS therefore uses
// simpleFullScreen (pre-Lion style: covers the display, hides menu bar and Dock, synchronous, no Space). The green
// button still enters native fullscreen; both count as fullscreen here.
import { BrowserWindow, screen } from 'electron';
import {
  MIN_HEIGHT, MIN_WIDTH, boundsVisible, readMachine, sanitizeMachine, windowSizes, writeMachine, type MachineConfig,
} from './machine';

export interface DisplayState { mode: MachineConfig['mode']; width: number; height: number }

export interface GameWindow {
  win: BrowserWindow;
  display(): DisplayState;
  /** Apply and persist; returns what is now in effect. */
  setDisplay(c: unknown): DisplayState;
  toggleFullscreen(): DisplayState;
  sizes(): { width: number; height: number }[];
}

export interface WindowOptions {
  preload: string;
  machineFile: string;
  hidden: boolean;
  dev: boolean;
  /** Steam Deck: always fullscreen at the native mode (§5), whatever machine.json says. */
  forceFullscreen?: boolean;
  /** Called after the display mode or size changed (also through Alt+Enter / F11 or the OS). */
  onDisplayChanged?(d: DisplayState): void;
}

export function createGameWindow(o: WindowOptions): GameWindow {
  let cfg = readMachine(o.machineFile);
  if (o.forceFullscreen) cfg = { ...cfg, mode: 'fullscreen' };
  const areas = () => screen.getAllDisplays().map((d) => d.workArea);
  const start = cfg.bounds && boundsVisible(cfg.bounds, areas()) ? cfg.bounds : null;

  const mac = process.platform === 'darwin';
  const win = new BrowserWindow({
    width: start?.width ?? cfg.width, height: start?.height ?? cfg.height,
    ...(start ? { x: start.x, y: start.y } : {}),
    useContentSize: !start,
    // Windows / Linux: start in fullscreen (no flash of a window). macOS: simpleFullScreen after show() (see above)
    fullscreen: !mac && !o.hidden && cfg.mode === 'fullscreen',
    minWidth: MIN_WIDTH, minHeight: MIN_HEIGHT,
    show: false, backgroundColor: '#0b0806', title: 'SUNSCAR', autoHideMenuBar: true,
    webPreferences: {
      preload: o.preload,
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      devTools: o.dev, spellcheck: false, backgroundThrottling: false,
    },
  });

  const save = () => { writeMachine(o.machineFile, cfg); };
  const state = (): DisplayState => ({ mode: cfg.mode, width: cfg.width, height: cfg.height });
  const changed = () => o.onDisplayChanged?.(state());
  const native = !o.hidden;

  const applyWindowed = () => {
    if (win.isDestroyed()) return;
    if (win.isMaximized()) win.unmaximize();
    const b = cfg.bounds;
    if (b && boundsVisible(b, areas())) win.setBounds(b);
    else { win.setContentSize(cfg.width, cfg.height); win.center(); }
  };

  const isFs = () => win.isFullScreen() || (mac && win.isSimpleFullScreen());

  const apply = () => {
    if (!native || win.isDestroyed()) return;
    if (cfg.mode === 'fullscreen') {
      if (isFs()) return;
      if (mac) win.setSimpleFullScreen(true);
      else win.setFullScreen(true);
      return;
    }
    if (mac && win.isSimpleFullScreen()) { win.setSimpleFullScreen(false); applyWindowed(); return; }
    if (win.isFullScreen()) {
      win.once('leave-full-screen', applyWindowed); // asynchronous on macOS
      win.setFullScreen(false);
    } else applyWindowed();
  };

  win.once('ready-to-show', () => {
    if (o.hidden) return;
    win.show();
    if (mac) win.focus();
    apply();
  });

  // the OS can switch too (macOS green button, window manager): follow it
  win.on('enter-full-screen', () => { if (cfg.mode !== 'fullscreen') { cfg.mode = 'fullscreen'; save(); changed(); } });
  win.on('leave-full-screen', () => { if (cfg.mode !== 'windowed') { cfg.mode = 'windowed'; save(); changed(); } });

  // remember a window the player moved or resized by hand
  let boundsTimer: ReturnType<typeof setTimeout> | null = null;
  const trackBounds = () => {
    if (boundsTimer) clearTimeout(boundsTimer);
    boundsTimer = setTimeout(() => {
      boundsTimer = null;
      if (win.isDestroyed() || !win.isVisible() || cfg.mode !== 'windowed' || isFs() || win.isMaximized() || win.isMinimized()) return;
      cfg.bounds = win.getBounds();
      save();
    }, 400);
  };
  win.on('resize', trackBounds);
  win.on('move', trackBounds);

  const setDisplay = (c: unknown): DisplayState => {
    const next = sanitizeMachine({ ...cfg, ...(typeof c === 'object' && c !== null ? c : {}), bounds: cfg.bounds });
    if (next.width !== cfg.width || next.height !== cfg.height) next.bounds = null; // a picked size re-centres
    cfg = next;
    save();
    apply();
    changed();
    return state();
  };

  const toggleFullscreen = () => setDisplay({ mode: cfg.mode === 'fullscreen' ? 'windowed' : 'fullscreen' });

  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11' || (input.alt && (input.key === 'Enter' || input.code === 'Enter' || input.code === 'NumpadEnter'))) {
      e.preventDefault();
      if (!input.isAutoRepeat) toggleFullscreen();
      return;
    }
    // no reload / zoom accelerators
    const mod = input.control || input.meta;
    if ((mod && /^(r|=|\+|-|0)$/i.test(input.key)) || input.key === 'F5') e.preventDefault();
  });

  return {
    win,
    display: state,
    setDisplay,
    toggleFullscreen,
    sizes() {
      const d = win.isDestroyed() ? screen.getPrimaryDisplay() : screen.getDisplayMatching(win.getBounds());
      return windowSizes(d.size, d.workAreaSize);
    },
  };
}
