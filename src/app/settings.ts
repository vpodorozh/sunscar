// Settings slice and store (PHASE1 P1-0 shape; P1-C builds the panel and applies values to fx/audio/input).
import type { Profile, Slice } from './profile';

export interface Settings {
  master: number; music: number; sfx: number; // 0..1
  shake: number; // 0..1
  flash: 'full' | 'reduced';
  hitstop: boolean; damageNumbers: boolean;
  quality: 'auto' | 'desktop' | 'mobile-high' | 'mobile-low'; // applied on next load
  speed: 1 | 2; // default game speed at run start
  // ── ST-0 reserved (STEAM.md §3.2, §4; rows built by ST-C, applied by ST-B / ST-C) ──
  /** HUD / overlay CSS zoom in percent; 'auto' resolves per device (150 on Steam Deck, else 100). */
  uiScale: UiScale;
  /** Multiplier on the tier's DPR cap, 0.5..1 in steps of 0.1. */
  renderScale: number;
  /** Radial stick dead zone, 0.05..0.4. */
  padDeadzone: number;
  /** Pad cursor speed multiplier, 0.5..2. */
  padCursorSpeed: number;
  padInvertY: boolean;
  /** Rumble on cannon fire and Core hits (off by default). */
  padVibration: boolean;
}

export type UiScale = 'auto' | 100 | 125 | 150;
export const UI_SCALES: readonly UiScale[] = ['auto', 100, 125, 150];

export interface SettingsStore {
  get(): Readonly<Settings>;
  set<K extends keyof Settings>(k: K, v: Settings[K]): void;
  /** `key` is the changed setting, or null when the whole slice changed (import / reset). */
  subscribe(fn: (s: Readonly<Settings>, key: keyof Settings | null) => void): () => void;
}

/** v2 (ST-0): adds uiScale, renderScale and the four pad fields; older docs get their defaults. */
export const SETTINGS_VERSION = 2;

export function defaultSettings(prefersReducedMotion = false): Settings {
  return {
    master: 1, music: 1, sfx: 1,
    shake: prefersReducedMotion ? 0 : 1,
    flash: prefersReducedMotion ? 'reduced' : 'full',
    hitstop: !prefersReducedMotion,
    damageNumbers: true,
    quality: 'auto',
    speed: 1,
    uiScale: 'auto',
    renderScale: 1,
    padDeadzone: 0.18,
    padCursorSpeed: 1,
    padInvertY: false,
    padVibration: false,
  };
}

const clamp01 = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d);
const clampTo = (v: unknown, lo: number, hi: number, d: number, step?: number) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return d;
  const c = Math.min(hi, Math.max(lo, v));
  return step ? Math.round(Math.round(c / step) * step * 1000) / 1000 : c;
};

/** Fill missing or invalid fields from defaults (hand-edited or partially imported docs). */
export function sanitizeSettings(v: unknown, base: Settings): Settings {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Partial<Record<keyof Settings, unknown>>;
  return {
    master: clamp01(o.master, base.master),
    music: clamp01(o.music, base.music),
    sfx: clamp01(o.sfx, base.sfx),
    shake: clamp01(o.shake, base.shake),
    flash: o.flash === 'full' || o.flash === 'reduced' ? o.flash : base.flash,
    hitstop: typeof o.hitstop === 'boolean' ? o.hitstop : base.hitstop,
    damageNumbers: typeof o.damageNumbers === 'boolean' ? o.damageNumbers : base.damageNumbers,
    quality: o.quality === 'auto' || o.quality === 'desktop' || o.quality === 'mobile-high' || o.quality === 'mobile-low' ? o.quality : base.quality,
    speed: o.speed === 2 ? 2 : o.speed === 1 ? 1 : base.speed,
    uiScale: UI_SCALES.includes(o.uiScale as UiScale) ? (o.uiScale as UiScale) : base.uiScale,
    renderScale: clampTo(o.renderScale, 0.5, 1, base.renderScale, 0.1),
    padDeadzone: clampTo(o.padDeadzone, 0.05, 0.4, base.padDeadzone),
    padCursorSpeed: clampTo(o.padCursorSpeed, 0.5, 2, base.padCursorSpeed),
    padInvertY: typeof o.padInvertY === 'boolean' ? o.padInvertY : base.padInvertY,
    padVibration: typeof o.padVibration === 'boolean' ? o.padVibration : base.padVibration,
  };
}

/** v1 → v2: keep every stored field; the reserved ST-0 fields take their defaults (sanitizeSettings fills them). */
export function migrateSettings(old: unknown, base: Settings): Settings {
  return sanitizeSettings(old, base);
}

/**
 * Thin typed wrapper over the `settings` profile slice. Reduced-motion defaults (shake 0, flash reduced, no
 * hit-stop) apply only when the slice is created for the first time (or after a profile reset); stored values win.
 * Call once per profile (a slice key can be defined only once).
 */
export function createSettings(profile: Profile, prefersReducedMotion: boolean): SettingsStore {
  const slice: Slice<Settings> = profile.defineSlice<Settings>({
    key: 'settings',
    version: SETTINGS_VERSION,
    defaults: () => defaultSettings(prefersReducedMotion),
    migrate: (old) => migrateSettings(old, defaultSettings(prefersReducedMotion)),
  });
  const base = defaultSettings(prefersReducedMotion);
  const subs = new Set<(s: Readonly<Settings>, key: keyof Settings | null) => void>();
  let current = sanitizeSettings(slice.get(), base);
  let changing: keyof Settings | null = null;
  slice.subscribe((v) => {
    current = sanitizeSettings(v, base);
    const key = changing;
    for (const fn of [...subs]) fn(current, key);
  });
  return {
    get: () => current,
    set(k, v) {
      if (current[k] === v) return;
      changing = k;
      try { slice.update((d) => { d[k] = v; }); } finally { changing = null; }
    },
    subscribe(fn) {
      subs.add(fn);
      return () => { subs.delete(fn); };
    },
  };
}
