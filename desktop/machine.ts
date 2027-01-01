// Per-machine display config (ST-A, docs/tech/STEAM.md §2.3 / §4): display mode, windowed size and the last window
// bounds live in `<userData>/machine.json`, outside the Steam Auto-Cloud directory (`<userData>/save/`), so a
// desktop's 4K fullscreen never lands on the Deck. Pure sanitizer plus an atomic file read / write; no Electron import,
// so it is unit-tested directly.
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';

export type DisplayMode = 'fullscreen' | 'windowed';

export interface Bounds { x: number; y: number; width: number; height: number }

export interface MachineConfig {
  /** Borderless fullscreen (default) or a window. */
  mode: DisplayMode;
  /** Windowed size (content size the player picked). */
  width: number;
  height: number;
  /** Last windowed position and size (moved or resized by hand); null = centre on the primary display. */
  bounds: Bounds | null;
}

export const MIN_WIDTH = 960;
export const MIN_HEIGHT = 540;
const MAX_SIDE = 16384;

/** Window sizes offered in windowed mode, before the display's native size (§4). */
export const WINDOW_SIZES: readonly { width: number; height: number }[] = [
  { width: 1280, height: 720 }, { width: 1600, height: 900 }, { width: 1920, height: 1080 },
];

export const defaultMachine = (): MachineConfig => ({ mode: 'fullscreen', width: 1280, height: 720, bounds: null });

const int = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
const side = (v: unknown, min: number, fallback: number): number => {
  const n = int(v);
  return n === null ? fallback : Math.min(MAX_SIDE, Math.max(min, n));
};

function sanitizeBounds(v: unknown): Bounds | null {
  if (typeof v !== 'object' || v === null) return null;
  const b = v as Record<string, unknown>;
  const x = int(b.x);
  const y = int(b.y);
  if (x === null || y === null || Math.abs(x) > MAX_SIDE * 4 || Math.abs(y) > MAX_SIDE * 4) return null;
  return { x, y, width: side(b.width, MIN_WIDTH, MIN_WIDTH), height: side(b.height, MIN_HEIGHT, MIN_HEIGHT) };
}

/** Any input → a valid config (unknown fields dropped, sizes clamped to the window minimum). */
export function sanitizeMachine(v: unknown): MachineConfig {
  const d = defaultMachine();
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return d;
  const o = v as Record<string, unknown>;
  return {
    mode: o.mode === 'windowed' || o.mode === 'fullscreen' ? o.mode : d.mode,
    width: side(o.width, MIN_WIDTH, d.width),
    height: side(o.height, MIN_HEIGHT, d.height),
    bounds: sanitizeBounds(o.bounds),
  };
}

/** True when at least a 100×60 corner of `b` lies on one of the displays' work areas (so the title bar is reachable). */
export function boundsVisible(b: Bounds, areas: readonly Bounds[]): boolean {
  return areas.some((a) => {
    const w = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x);
    const h = Math.min(b.y + 60, a.y + a.height) - Math.max(b.y, a.y);
    return w >= 100 && h >= 60;
  });
}

/** Sizes for the windowed list: the fixed ladder that fits the work area, then the display's native size. */
export function windowSizes(native: { width: number; height: number }, work: { width: number; height: number }): { width: number; height: number }[] {
  const out = WINDOW_SIZES.filter((s) => s.width <= work.width && s.height <= work.height && !(s.width === native.width && s.height === native.height));
  out.push({ width: Math.max(MIN_WIDTH, native.width), height: Math.max(MIN_HEIGHT, native.height) });
  return out;
}

export function readMachine(file: string): MachineConfig {
  try { return sanitizeMachine(JSON.parse(readFileSync(file, 'utf8'))); } catch { return defaultMachine(); }
}

/** Atomic write (temp file, fsync, rename). Errors are swallowed: display config is a convenience. */
export function writeMachine(file: string, c: MachineConfig): boolean {
  try {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    const fd = openSync(tmp, 'w');
    try {
      writeSync(fd, JSON.stringify(sanitizeMachine(c)));
      fsyncSync(fd);
    } finally { closeSync(fd); }
    renameSync(tmp, file);
    return true;
  } catch { return false; }
}
