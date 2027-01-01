// Windows XInput fallback (ST-A, docs/tech/STEAM.md D6 / §3.1). On Windows, Electron sometimes sees no pad through the
// Web Gamepad API while Steam Input is on; XInputGetState through Koffi sidesteps Chromium. The main process polls every
// 8 ms while a window is focused and sends `pad:xinput` with a PadSnapshot (`id: 'xinput:<n>'`) when the state
// changes, and null once when the pad disconnects. ST-B's source list prefers it over web pads. Never runs elsewhere.
// The state → snapshot mapping is pure and unit-tested with fixtures (no DLL in tests).
import type { PadButton, PadSnapshot } from '../src/app/pad/types';

/** XINPUT_GAMEPAD, as the DLL fills it. */
export interface XInputGamepad {
  wButtons: number;
  bLeftTrigger: number;
  bRightTrigger: number;
  sThumbLX: number;
  sThumbLY: number;
  sThumbRX: number;
  sThumbRY: number;
}

/** XINPUT_GAMEPAD_* button bits → standard-mapping names (triggers are analog, handled separately). */
export const XINPUT_BUTTONS: readonly [bit: number, name: PadButton][] = [
  [0x0001, 'up'], [0x0002, 'down'], [0x0004, 'left'], [0x0008, 'right'],
  [0x0010, 'menu'], [0x0020, 'view'], [0x0040, 'l3'], [0x0080, 'r3'],
  [0x0100, 'lb'], [0x0200, 'rb'],
  [0x1000, 'a'], [0x2000, 'b'], [0x4000, 'x'], [0x8000, 'y'],
];

const stick = (v: number) => {
  const n = Number(v) || 0;
  return Math.max(-1, Math.min(1, n < 0 ? n / 32768 : n / 32767));
};
const round = (v: number) => Math.round(v * 10000) / 10000 || 0; // no -0

/** One XInput state → the snapshot wire shape. XInput Y is positive up; the standard mapping is positive down. */
export function xinputToSnapshot(index: number, g: XInputGamepad): PadSnapshot {
  const buttons: PadSnapshot['buttons'] = {};
  const bits = Number(g.wButtons) >>> 0;
  for (const [bit, name] of XINPUT_BUTTONS) if (bits & bit) buttons[name] = 1;
  const lt = Math.max(0, Math.min(255, Number(g.bLeftTrigger) || 0)) / 255;
  const rt = Math.max(0, Math.min(255, Number(g.bRightTrigger) || 0)) / 255;
  if (lt > 0) buttons.lt = round(lt);
  if (rt > 0) buttons.rt = round(rt);
  return {
    id: `xinput:${index}`,
    buttons,
    axes: { lx: round(stick(g.sThumbLX)), ly: round(-stick(g.sThumbLY)), rx: round(stick(g.sThumbRX)), ry: round(-stick(g.sThumbRY)) },
  };
}

export interface XInputPoller { stop(): void }

const ERROR_SUCCESS = 0;
const POLL_MS = 8;
/** Scanning disconnected slots is slow in XInput: look for a new pad only this often. */
const SCAN_MS = 1000;

/**
 * Start polling on Windows. `active()` gates the poll (a focused window); `send` gets each changed snapshot and one
 * null on disconnect. Returns null where XInput is unavailable (not Windows, no DLL, Koffi failed to load).
 */
export function startXInput(send: (s: PadSnapshot | null) => void, active: () => boolean, log: (m: string) => void): XInputPoller | null {
  if (process.platform !== 'win32') return null;
  let getState: (index: number, out: { dwPacketNumber?: number; Gamepad?: XInputGamepad }) => number;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi') as {
      load(p: string): { func(sig: string): (...a: unknown[]) => unknown };
      struct(name: string, def: Record<string, unknown>): unknown;
    };
    let lib;
    try { lib = koffi.load('xinput1_4.dll'); } catch { lib = koffi.load('xinput9_1_0.dll'); }
    koffi.struct('XINPUT_GAMEPAD', {
      wButtons: 'uint16', bLeftTrigger: 'uint8', bRightTrigger: 'uint8',
      sThumbLX: 'int16', sThumbLY: 'int16', sThumbRX: 'int16', sThumbRY: 'int16',
    });
    koffi.struct('XINPUT_STATE', { dwPacketNumber: 'uint32', Gamepad: 'XINPUT_GAMEPAD' });
    getState = lib.func('uint32 __stdcall XInputGetState(uint32 dwUserIndex, _Out_ XINPUT_STATE *pState)') as typeof getState;
  } catch (err) {
    log(`xinput: unavailable: ${String(err)}`);
    return null;
  }

  let index = -1;
  let packet = -1;
  let lastScan = -Infinity;
  const read = (i: number) => {
    const out: { dwPacketNumber?: number; Gamepad?: XInputGamepad } = {};
    try { return getState(i, out) === ERROR_SUCCESS ? out : null; } catch { return null; }
  };
  const timer = setInterval(() => {
    if (!active()) return;
    if (index < 0) {
      const now = Date.now();
      if (now - lastScan < SCAN_MS) return;
      lastScan = now;
      for (let i = 0; i < 4 && index < 0; i++) if (read(i)) index = i;
      if (index < 0) return;
      packet = -1;
    }
    const s = read(index);
    if (!s || !s.Gamepad) {
      index = -1;
      send(null);
      return;
    }
    if (s.dwPacketNumber === packet) return;
    packet = s.dwPacketNumber ?? -1;
    send(xinputToSnapshot(index, s.Gamepad));
  }, POLL_MS);
  log('xinput: polling');
  return { stop: () => clearInterval(timer) };
}
