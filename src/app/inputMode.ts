// Last-used input device (ST-0, docs/tech/STEAM.md §3.1): 'kbm' | 'pad' | 'touch'. Mirrored to `<html data-input>`
// and emitted as the bus event `input_mode`. Glyphs, hints and the pad cursor read it. A lock (Steam Deck, D9) pins
// the effective mode for glyph purposes while the underlying device keeps being tracked.
import type { AppBus } from './bus';

export type InputMode = 'kbm' | 'pad' | 'touch';

export interface InputModeStore {
  /** Effective mode (the lock wins). */
  get(): InputMode;
  /** The device that produced input last, ignoring the lock. */
  device(): InputMode;
  /** Report input from a device. */
  set(m: InputMode): void;
  /** Pin the effective mode (`'pad'` on Deck), or release with null. */
  lock(m: InputMode | null): void;
  subscribe(fn: (m: InputMode) => void): () => void;
}

export interface InputModeOptions {
  /** Element that gets `data-input` (usually `document.documentElement`). */
  root?: { dataset: DOMStringMap } | null;
  bus?: Pick<AppBus, 'emit'> | null;
}

export function createInputMode(initial: InputMode, opts: InputModeOptions = {}): InputModeStore {
  let dev: InputMode = initial;
  let locked: InputMode | null = null;
  let shown: InputMode = initial;
  const subs = new Set<(m: InputMode) => void>();
  if (opts.root) opts.root.dataset.input = shown;
  const publish = () => {
    const next = locked ?? dev;
    if (next === shown) return;
    shown = next;
    if (opts.root) opts.root.dataset.input = shown;
    opts.bus?.emit({ e: 'input_mode', mode: shown });
    for (const fn of [...subs]) fn(shown);
  };
  return {
    get: () => shown,
    device: () => dev,
    set(m) { dev = m; publish(); },
    lock(m) { locked = m; publish(); },
    subscribe(fn) { subs.add(fn); return () => { subs.delete(fn); }; },
  };
}

/**
 * DOM listeners that hand the mode back from the pad: a key press or a real mouse move while in 'pad' mode switches
 * to 'kbm'. Touch and the mouse-vs-touch switch stay with src/app/input.ts (`onInputKind`), so a browser without a
 * pad behaves exactly as before ST-0. Returns the uninstall function.
 */
export function installInputModeDom(store: InputModeStore, target: Pick<Window, 'addEventListener' | 'removeEventListener'>): () => void {
  const key = () => { if (store.device() === 'pad') store.set('kbm'); };
  const move = (e: PointerEvent) => {
    if (store.device() !== 'pad' || e.pointerType === 'touch') return;
    if (Math.abs(e.movementX) + Math.abs(e.movementY) < 2) return; // synthetic / jitter moves
    store.set('kbm');
  };
  target.addEventListener('keydown', key, { capture: true });
  target.addEventListener('pointermove', move, { capture: true });
  return () => {
    target.removeEventListener('keydown', key, { capture: true });
    target.removeEventListener('pointermove', move, { capture: true });
  };
}
