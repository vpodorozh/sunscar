// Virtual pad (ST-0): the snapshot `__game.pad(state)` sets with `?test` / `?debug`, read by ST-B's source list as
// the highest-priority source while it is non-null. No DOM access; safe in every build (the write hook is gated).
import type { PadSnapshot, PadSource } from './types';

let current: PadSnapshot | null = null;

/** Set (or clear with null) the virtual pad. The object is copied; later mutation by the caller has no effect. */
export function setVirtualPad(s: PadSnapshot | null): void {
  current = s ? { id: String(s.id ?? 'virtual'), buttons: { ...(s.buttons ?? {}) }, axes: { ...(s.axes ?? {}) } } : null;
}

export const virtualPadSource: PadSource = { kind: 'virtual', poll: () => current };
