// Pad sources in priority order (ST-B, STEAM.md §3.1 / §9 ST-B): the virtual test pad (non-null wins), then the
// Windows XInput fallback from the desktop shell (D6; when it reports a pad, web pads are ignored so one physical pad
// never counts twice), then the first Web Gamepad API pad with the standard mapping that has produced input.
import { desktopBridge } from '../desktop/bridge';
import { PAD_AXES, PAD_BUTTONS, type PadSnapshot, type PadSource, type PadSourceKind } from './types';
import { virtualPadSource } from './virtual';

/** The first non-null snapshot, in list order. */
export function pickSnapshot(sources: readonly PadSource[], nowMs: number): { snap: PadSnapshot; kind: PadSourceKind } | null {
  for (const s of sources) {
    const snap = s.poll(nowMs);
    if (snap) return { snap, kind: s.kind };
  }
  return null;
}

/** Minimal shape of a Web Gamepad this module reads (lets unit tests pass plain objects). */
export interface WebPadLike {
  id: string;
  index: number;
  connected: boolean;
  mapping: string;
  buttons: readonly { value: number; pressed: boolean }[];
  axes: readonly number[];
  vibrationActuator?: { playEffect?(type: string, params: Record<string, number>): Promise<unknown> } | null;
}

export function webPadSnapshot(p: WebPadLike): PadSnapshot {
  const buttons: PadSnapshot['buttons'] = {};
  const axes: PadSnapshot['axes'] = {};
  PAD_BUTTONS.forEach((b, i) => {
    const x = p.buttons[i];
    if (x) buttons[b] = Math.max(x.value ?? 0, x.pressed ? 1 : 0);
  });
  PAD_AXES.forEach((a, i) => { const v = p.axes[i]; if (typeof v === 'number') axes[a] = v; });
  return { id: p.id, buttons, axes };
}

const active = (p: WebPadLike): boolean => p.buttons.some((b) => b.pressed || b.value > 0.5) || p.axes.some((v) => Math.abs(v) > 0.35);

export interface WebPadSource extends PadSource {
  /** The pad the source reads now (for rumble), or null. */
  current(): WebPadLike | null;
}

/** Web Gamepad API source. `getPads` is injectable for tests. */
export function createWebPadSource(getPads: () => readonly (WebPadLike | null)[] = defaultGetPads): WebPadSource {
  let index: number | null = null;
  let cur: WebPadLike | null = null;
  return {
    kind: 'web',
    current: () => cur,
    poll() {
      let pads: readonly (WebPadLike | null)[];
      try { pads = getPads(); } catch { pads = []; }
      cur = null;
      if (index !== null) {
        const p = pads[index];
        if (p && p.connected && p.mapping === 'standard') cur = p;
        else index = null;
      }
      if (!cur) {
        for (const p of pads) {
          if (p && p.connected && p.mapping === 'standard' && active(p)) { cur = p; index = p.index; break; }
        }
      }
      return cur ? webPadSnapshot(cur) : null;
    },
  };
}

function defaultGetPads(): readonly (WebPadLike | null)[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
  return navigator.getGamepads() as unknown as readonly (WebPadLike | null)[];
}

/** XInput snapshots pushed by the desktop shell (Windows only); caches the last one. */
export function createXInputSource(subscribe: ((cb: (s: PadSnapshot | null) => void) => void) | null): PadSource | null {
  if (!subscribe) return null;
  let last: PadSnapshot | null = null;
  subscribe((s) => { last = s; });
  return { kind: 'xinput', poll: () => last };
}

export interface PadSources {
  list: PadSource[];
  web: WebPadSource;
}

/** The desktop shell bridge in the Steam build only; the web and portal builds carry no shell lookup (ST-0 rule). */
export function shellBridge(): ReturnType<typeof desktopBridge> {
  return import.meta.env.VITE_PORTAL === 'steam' ? desktopBridge() : undefined;
}

export function createPadSources(): PadSources {
  const web = createWebPadSource();
  const bridge = shellBridge();
  const xinput = createXInputSource(bridge ? (cb) => bridge.pad.onXInput(cb) : null);
  return { list: [virtualPadSource, ...(xinput ? [xinput] : []), web], web };
}
