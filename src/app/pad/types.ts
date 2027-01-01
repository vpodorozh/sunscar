// Gamepad contract (ST-0, docs/tech/STEAM.md §3.1). Types and name tables only; ST-B owns every other file in
// src/app/pad/ (sources, state, actions, cursor). Names are Xbox-style; the order of PAD_BUTTONS is the W3C "standard"
// mapping index order (https://w3c.github.io/gamepad/#remapping), so `buttons[i]` of a standard web pad is PAD_BUTTONS[i].

export const PAD_BUTTONS = [
  'a', 'b', 'x', 'y', // 0–3 face: bottom, right, left, top
  'lb', 'rb', 'lt', 'rt', // 4–7 shoulders and triggers
  'view', 'menu', // 8–9 (Back / Select, Start / Options)
  'l3', 'r3', // 10–11 stick clicks
  'up', 'down', 'left', 'right', // 12–15 d-pad
  'home', // 16 guide / PS button (often swallowed by Steam or the OS)
] as const;
export type PadButton = (typeof PAD_BUTTONS)[number];

/** Standard-mapping axis order: left stick X / Y, right stick X / Y. Y is positive downwards. */
export const PAD_AXES = ['lx', 'ly', 'rx', 'ry'] as const;
export type PadAxis = (typeof PAD_AXES)[number];

/** Where a snapshot came from. `xinput` is the Windows main-process fallback (D6); `virtual` is `__game.pad()`. */
export type PadSourceKind = 'web' | 'xinput' | 'virtual';

/** Glyph family, chosen from the pad id (D9). */
export type PadFamily = 'xbox' | 'playstation' | 'generic';

/**
 * Raw input of one pad for one poll, before dead zones, edges and repeat. Missing entries read as 0. Button values
 * are 0..1 (triggers are analog), axis values -1..1. This is also the wire shape of `DesktopBridge.pad.onXInput` and
 * of the `__game.pad()` test hook.
 */
export interface PadSnapshot {
  /** Free-form device id (`Gamepad.id`, `xinput:0`, `virtual`). */
  id: string;
  buttons: Partial<Record<PadButton, number>>;
  axes: Partial<Record<PadAxis, number>>;
}

/** One input backend. `poll` is called once per frame; null = no pad on this source. */
export interface PadSource {
  readonly kind: PadSourceKind;
  poll(nowMs: number): PadSnapshot | null;
}

/** Processed state for one frame (ST-B `state.ts` produces it from the chosen source's snapshot). */
export interface PadState {
  connected: boolean;
  source: PadSourceKind | null;
  id: string;
  family: PadFamily;
  /** Held this frame (analog buttons above their press threshold). */
  down: Readonly<Record<PadButton, boolean>>;
  /** Went down this frame. */
  pressed: Readonly<Record<PadButton, boolean>>;
  /** Went up this frame. */
  released: Readonly<Record<PadButton, boolean>>;
  /** Pressed this frame or auto-repeated (d-pad and left-stick directions: 350 ms, then every 110 ms). */
  repeat: Readonly<Record<'up' | 'down' | 'left' | 'right', boolean>>;
  /** Analog values after the radial dead zone and response curve. */
  axes: Readonly<Record<PadAxis, number>>;
  /** Trigger values 0..1 after their dead zone. */
  triggers: Readonly<{ lt: number; rt: number }>;
}

/** Tunables read from settings (`padDeadzone`, `padCursorSpeed`, `padInvertY`, `padVibration`). */
export interface PadTuning {
  deadzone: number;
  cursorSpeed: number;
  invertY: boolean;
  vibration: boolean;
}

export const PAD_DEFAULTS: Readonly<PadTuning> = { deadzone: 0.18, cursorSpeed: 1, invertY: false, vibration: false };
/** Repeat timing for d-pad / stick navigation (ms). */
export const PAD_REPEAT_DELAY_MS = 350;
export const PAD_REPEAT_EVERY_MS = 110;
