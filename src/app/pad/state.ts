// Raw pad snapshot → processed PadState (ST-B, STEAM.md §3.1). Pure: no DOM, the clock comes in as an argument, so
// dead zones, edges and repeat are unit-tested with fake times (tests/unit/pad-state.test.ts).
import { padFamily } from './family';
import {
  PAD_AXES, PAD_BUTTONS, PAD_REPEAT_DELAY_MS, PAD_REPEAT_EVERY_MS,
  type PadAxis, type PadButton, type PadSnapshot, type PadSourceKind, type PadState,
} from './types';

export type PadDir = 'up' | 'down' | 'left' | 'right';
export const PAD_DIRS: readonly PadDir[] = ['up', 'down', 'left', 'right'];

/** A button counts as held above this value (analog triggers included). */
export const PRESS_THRESHOLD = 0.5;
/** Trigger dead zone (triggers rest slightly above 0 on many pads). */
export const TRIGGER_DEADZONE = 0.08;
/** Left-stick deflection that counts as a navigation direction (menus, repeat). */
export const STICK_NAV_THRESHOLD = 0.55;

type Flags = Record<PadButton, boolean>;
const noButtons = (): Flags => Object.fromEntries(PAD_BUTTONS.map((b) => [b, false])) as Flags;
const noAxes = (): Record<PadAxis, number> => ({ lx: 0, ly: 0, rx: 0, ry: 0 });
const noDirs = (): Record<PadDir, boolean> => ({ up: false, down: false, left: false, right: false });

export function emptyPadState(): PadState {
  return {
    connected: false, source: null, id: '', family: 'xbox',
    down: noButtons(), pressed: noButtons(), released: noButtons(), repeat: noDirs(),
    axes: noAxes(), triggers: { lt: 0, rt: 0 },
  };
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Radial dead zone plus response curve for one stick. Inside the dead zone → 0; outside, the magnitude is rescaled to
 * 0..1 and bent (40 % linear, 60 % quadratic) for fine aim near the centre with full speed at the rim.
 */
export function shapeStick(x: number, y: number, deadzone: number): [number, number] {
  const m = Math.hypot(x, y);
  if (m <= deadzone || m === 0) return [0, 0];
  const s = clamp((Math.min(1, m) - deadzone) / (1 - deadzone), 0, 1);
  const k = (0.4 * s + 0.6 * s * s) / m;
  return [clamp(x * k, -1, 1), clamp(y * k, -1, 1)];
}

export function shapeTrigger(v: number): number {
  return v <= TRIGGER_DEADZONE ? 0 : clamp((v - TRIGGER_DEADZONE) / (1 - TRIGGER_DEADZONE), 0, 1);
}

/** Turns successive snapshots into PadState: edges against the previous poll, auto-repeat for directions. */
export class PadProcessor {
  private prevDown: Flags = noButtons();
  private prevDir: Record<PadDir, boolean> = noDirs();
  private dirSince: Record<PadDir, number> = { up: 0, down: 0, left: 0, right: 0 };
  private dirNext: Record<PadDir, number> = { up: 0, down: 0, left: 0, right: 0 };
  private lastId = '';

  /** `snap` null = no pad; every edge releases. */
  update(snap: PadSnapshot | null, source: PadSourceKind | null, nowMs: number, deadzone: number): PadState {
    const st = emptyPadState();
    const down = st.down as Flags;
    const pressed = st.pressed as Flags;
    const released = st.released as Flags;
    if (snap) {
      st.connected = true;
      st.source = source;
      st.id = snap.id;
      if (snap.id !== this.lastId) this.lastId = snap.id;
      st.family = padFamily(snap.id);
      for (const b of PAD_BUTTONS) down[b] = num(snap.buttons[b]) > PRESS_THRESHOLD;
      const raw = Object.fromEntries(PAD_AXES.map((a) => [a, clamp(num(snap.axes[a]), -1, 1)])) as Record<PadAxis, number>;
      const [lx, ly] = shapeStick(raw.lx, raw.ly, deadzone);
      const [rx, ry] = shapeStick(raw.rx, raw.ry, deadzone);
      st.axes = { lx, ly, rx, ry };
      st.triggers = { lt: shapeTrigger(num(snap.buttons.lt)), rt: shapeTrigger(num(snap.buttons.rt)) };
      // navigation direction from the raw stick (the dead zone would make menu flicks feel late)
      const dir = noDirs();
      if (Math.max(Math.abs(raw.lx), Math.abs(raw.ly)) >= STICK_NAV_THRESHOLD) {
        if (Math.abs(raw.lx) > Math.abs(raw.ly)) dir[raw.lx > 0 ? 'right' : 'left'] = true;
        else dir[raw.ly > 0 ? 'down' : 'up'] = true;
      }
      for (const d of PAD_DIRS) if (down[d]) dir[d] = true;
      this.repeatDirs(dir, st.repeat as Record<PadDir, boolean>, nowMs);
    } else {
      this.repeatDirs(noDirs(), st.repeat as Record<PadDir, boolean>, nowMs);
    }
    for (const b of PAD_BUTTONS) {
      pressed[b] = down[b] && !this.prevDown[b];
      released[b] = !down[b] && this.prevDown[b];
    }
    this.prevDown = { ...down };
    return st;
  }

  private repeatDirs(dir: Record<PadDir, boolean>, out: Record<PadDir, boolean>, now: number): void {
    for (const d of PAD_DIRS) {
      if (dir[d] && !this.prevDir[d]) {
        out[d] = true;
        this.dirSince[d] = now;
        this.dirNext[d] = now + PAD_REPEAT_DELAY_MS;
      } else if (dir[d] && now >= this.dirNext[d]) {
        out[d] = true;
        this.dirNext[d] = Math.max(this.dirNext[d] + PAD_REPEAT_EVERY_MS, now - PAD_REPEAT_EVERY_MS + 1);
      }
      this.prevDir[d] = dir[d];
    }
  }
}

/** True when the state carries any deliberate input (a held button, a trigger or a stick past the dead zone). */
export function padHasInput(st: PadState): boolean {
  if (!st.connected) return false;
  for (const b of PAD_BUTTONS) if (st.down[b]) return true;
  return st.triggers.lt > 0 || st.triggers.rt > 0 || st.axes.lx !== 0 || st.axes.ly !== 0 || st.axes.rx !== 0 || st.axes.ry !== 0;
}
