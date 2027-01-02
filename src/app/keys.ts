// Keyboard bindings (review S7): physical keys (KeyboardEvent.code) so AZERTY / Dvorak keep the same positions.
// One rebindable key per action; the arrows and the numpad stay as fixed aliases unless the player binds them to
// something else. Escape (cancel) is never rebindable. Pure except for `keysSlice`.
import type { KeyAction } from './input';
import type { Profile, Slice } from './profile';

export type BindableAction = Exclude<KeyAction, 'cancel'>;
export type KeyOverrides = Partial<Record<BindableAction, string>>;

export const DEFAULT_KEYS: Record<BindableAction, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD',
  build1: 'Digit1', build2: 'Digit2', build3: 'Digit3', build4: 'Digit4', build5: 'Digit5', build6: 'Digit6', build7: 'Digit7', build8: 'Digit8',
  upgrade: 'KeyU', branchA: 'KeyZ', branchB: 'KeyC', sell: 'KeyX', target: 'KeyT', orbital: 'KeyQ', overcharge: 'KeyE',
  next: 'Space', speed: 'KeyF', pause: 'KeyP', mute: 'KeyM', home: 'Home',
  gate: 'KeyG', // MAPS2 map action
  fort: 'KeyB', flash: 'KeyR', // fort:
};

export const BINDABLE = Object.keys(DEFAULT_KEYS) as BindableAction[];

const ALIASES: Record<string, KeyAction> = {
  ArrowUp: 'forward', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right',
  Numpad1: 'build1', Numpad2: 'build2', Numpad3: 'build3', Numpad4: 'build4', Numpad5: 'build5', Numpad6: 'build6', Numpad7: 'build7', Numpad8: 'build8',
};

/** Keys that cannot be bound: menu keys, modifiers and the shell's own shortcuts. */
export const isReserved = (code: string): boolean =>
  !code || /^(Escape|Tab|Enter|NumpadEnter|CapsLock|ContextMenu|F\d+|(Shift|Control|Alt|Meta|OS)(Left|Right)?)$/.test(code);

let bound: Record<BindableAction, string> = { ...DEFAULT_KEYS };
let byCode: Record<string, KeyAction> = build(bound);
const subs = new Set<() => void>();

function build(b: Record<BindableAction, string>): Record<string, KeyAction> {
  const map: Record<string, KeyAction> = { ...ALIASES, Escape: 'cancel' };
  for (const a of BINDABLE) map[b[a]] = a;
  return map;
}

/** Stored overrides made safe: known actions, bindable codes, no key used twice. */
export function sanitizeKeys(v: unknown): KeyOverrides {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  const all = { ...DEFAULT_KEYS };
  for (const a of BINDABLE) {
    const c = o[a];
    if (typeof c === 'string' && /^[A-Za-z0-9]{1,24}$/.test(c) && !isReserved(c)) all[a] = c;
  }
  if (new Set(Object.values(all)).size !== BINDABLE.length) return {}; // hand-edited duplicate: back to defaults
  return overridesOf(all);
}

function overridesOf(all: Record<BindableAction, string>): KeyOverrides {
  const out: KeyOverrides = {};
  for (const a of BINDABLE) if (all[a] !== DEFAULT_KEYS[a]) out[a] = all[a];
  return out;
}

/**
 * Bind `code` to `action`. A key already used by another action is swapped: that action takes the old key, so no
 * action is ever left unbound. Returns the new overrides and the action that moved (null: no conflict).
 */
export function rebind(current: KeyOverrides, action: BindableAction, code: string): { keys: KeyOverrides; moved: BindableAction | null } {
  const all = { ...DEFAULT_KEYS, ...current };
  const moved = BINDABLE.find((a) => a !== action && all[a] === code) ?? null;
  if (moved) all[moved] = all[action];
  all[action] = code;
  return { keys: overridesOf(all), moved };
}

export function applyKeys(overrides: KeyOverrides): void {
  bound = { ...DEFAULT_KEYS, ...overrides };
  byCode = build(bound);
  for (const fn of subs) fn();
}

export function onKeys(fn: () => void): void { subs.add(fn); }
export const actionForCode = (code: string): KeyAction | null => (Object.hasOwn(byCode, code) ? byCode[code]! : null);
export const boundCode = (a: BindableAction): string => bound[a];

const LABELS: Record<string, string> = {
  Space: 'SPACE', Home: 'HOME', End: 'END', PageUp: 'PGUP', PageDown: 'PGDN', Insert: 'INS', Delete: 'DEL', Backspace: 'BKSP',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', IntlBackslash: '\\', Semicolon: ';', Quote: "'",
  Backquote: '`', Comma: ',', Period: '.', Slash: '/', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
};

/** Short cap text for a physical key: KeyQ → Q, Digit3 → 3, Numpad3 → NUM3. */
export function keyLabel(code: string): string {
  return LABELS[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'NUM').toUpperCase();
}

export const actionLabel = (a: BindableAction): string => keyLabel(bound[a]);

/** The profile slice behind the bindings; defining it applies the stored keys and keeps them applied. */
export function defineKeys(profile: Profile): Slice<{ bind: KeyOverrides }> {
  const slice = profile.defineSlice<{ bind: KeyOverrides }>({
    key: 'keys', version: 1, defaults: () => ({ bind: {} }),
    sanitize: (v) => ({ bind: sanitizeKeys((v as { bind?: unknown } | null)?.bind) }),
  });
  applyKeys(slice.get().bind);
  slice.subscribe((v) => applyKeys(v.bind));
  return slice;
}
