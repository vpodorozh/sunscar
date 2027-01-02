// Player profile (roadmap 1.1, PHASE1 P1-0, OVERVIEW C-3): one versioned JSON document in storage, split into
// slices. Each feature owns its slice (key reserved in SliceKey), so no two packages edit one schema block.
//
// Document on disk:  { v: 1, slices: { [key]: { v: number, d: unknown } } }
// - Unknown slice keys are preserved untouched (an older build loading a newer doc does not destroy data).
// - A slice stored with an older version runs its `migrate(old, fromVersion)`; a failing migrate, a missing migrate,
//   a newer version or a malformed entry resets only that slice to `defaults()`.
// - Corrupt JSON or a wrong top-level shape: the raw text is copied to `sunscar.profile.corrupt` (single slot), the
//   profile starts fresh and the bus receives { e: 'screen', id: 'profile-reset' }.
// - Saves are debounced (SAVE_DEBOUNCE_MS); `flush()` writes synchronously (installed on pagehide / hidden).
//
// Usage from a feature:
//   const bests = profile.defineSlice<Bests>({ key: 'bests', version: 1, defaults: () => ({}) });
//   bests.update((d) => { d[key] = entry; });
import { bus as appBus, type AppBus } from './bus';
import { safeGet, safeRemove, safeSet, storageAvailable } from './storage';

export const PROFILE_KEY = 'sunscar.profile.v1';
export const CORRUPT_KEY = 'sunscar.profile.corrupt';
export const LEGACY_ROTATE_HINT_KEY = 'sunscar.rotate-hint';
export const SAVE_DEBOUNCE_MS = 250;
export const EXPORT_PREFIX = 'SSC1';

/** Reserved slice keys (OVERVIEW C-3). Owner package in brackets. */
export type SliceKey =
  | 'flags' // [P1-0]
  | 'settings' // [P1-0 shape, P1-C UI]
  | 'bests' // [P1-A]
  | 'run' // [P1-A autosave]
  | 'counters' // [P1-D]
  | 'coach' // [P1-B]
  | 'medals' // [P2-B]
  | 'lastRun' // [P2-B]
  | 'arsenal' // [P2-C]
  | 'feats' // [P2-C]
  | 'daily' // [P2-D]
  | 'rivals' // [P4-C]
  | 'rotation' // [P4-D]
  | 'pwa' // [P4-B]
  | 'locale' // [P4-E]
  | 'mech' // [MAPS2: seen mechanic hints]
  | 'keys' // [keyboard bindings]
  | 'campaign'; // [CAMPAIGN P0 contract, package A logic]

export interface SliceDef<T> {
  key: SliceKey;
  version: number;
  /** Fresh value. Called on first creation, after a reset, and when a stored entry cannot be used. */
  defaults: () => T;
  /** Bring a value stored at `from` (< version) up to `version`. Throwing resets the slice to defaults. */
  migrate?: (old: unknown, from: number) => T;
  /**
   * Validate a stored value (load and import): return a well-typed copy with bad fields dropped / clamped. Runs on
   * every value read from storage or an import code, after any migrate. Throwing resets the slice to defaults.
   */
  sanitize?: (v: unknown) => T;
}

export interface Slice<T> {
  get(): Readonly<T>;
  /** Mutate a draft (deep copy of the current value); saves (debounced) and notifies subscribers. */
  update(fn: (draft: T) => void): void;
  replace(v: T): void;
  /** Called after every change (update/replace/import/reset). Returns the unsubscribe function. */
  subscribe(fn: (v: Readonly<T>) => void): () => void;
}

export interface ProfileDoc { v: 1; slices: Record<string, { v: number; d: unknown }> }

export type ImportResult = { ok: true } | { ok: false; reason: 'format' | 'checksum' | 'version' };

export interface Profile {
  defineSlice<T>(def: SliceDef<T>): Slice<T>;
  /** 'SSC1.' + base64url(JSON doc) + '.' + fnv1a checksum (8 hex chars) of the base64url part. */
  exportCode(): string;
  importCode(code: string): ImportResult;
  /** Keeps nothing: every slice back to defaults, unknown slices dropped, subscribers notified, saved at once. */
  resetAll(): void;
  /** false → UI shows "Progress is not saved on this device". */
  readonly persistent: boolean;
  /** Synchronous save of any pending change. */
  flush(): void;
  /** Deep copy of the current document (debug hook `__game.profile()`). */
  snapshot(): ProfileDoc;
}

// ---- helpers ---------------------------------------------------------------

/** 32-bit FNV-1a over UTF-16 code units, as 8 lowercase hex chars. */
export function fnv1a(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64: string): string {
  const std = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(std + '='.repeat((4 - (std.length % 4)) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function isDoc(v: unknown): v is ProfileDoc {
  return isObj(v) && v.v === 1 && isObj(v.slices);
}

const freshDoc = (): ProfileDoc => ({ v: 1, slices: {} });

// ---- profile ---------------------------------------------------------------

interface Entry {
  def: SliceDef<unknown>;
  value: unknown;
  subs: Set<(v: unknown) => void>;
}

export interface ProfileOptions {
  bus?: AppBus;
  storageKey?: string;
  debounceMs?: number;
}

export function createProfile(opts: ProfileOptions = {}): Profile {
  const key = opts.storageKey ?? PROFILE_KEY;
  const debounce = opts.debounceMs ?? SAVE_DEBOUNCE_MS;
  const bus = opts.bus ?? appBus;
  const entries = new Map<string, Entry>();
  let doc = load();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastSaveOk = true;

  function load(): ProfileDoc {
    const raw = safeGet(key);
    if (raw === null) return freshDoc();
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { parsed = undefined; }
    if (isDoc(parsed)) return parsed;
    safeSet(CORRUPT_KEY, raw);
    console.warn('[profile] stored profile unreadable; starting fresh (copy kept under', CORRUPT_KEY + ')');
    bus.emit({ e: 'screen', id: 'profile-reset' });
    return freshDoc();
  }

  /** Resolve a slice value from the current doc; returns [value, changed] (changed → must be written back). */
  function resolve(def: SliceDef<unknown>): [unknown, boolean] {
    const [v, changed] = resolveRaw(def);
    if (!def.sanitize) return [v, changed];
    try {
      const clean = def.sanitize(clone(v));
      return [clean, changed || JSON.stringify(clean) !== JSON.stringify(v)];
    } catch (err) {
      console.warn(`[profile] slice '${def.key}' failed validation; reset`, err);
      return [def.defaults(), true];
    }
  }

  function resolveRaw(def: SliceDef<unknown>): [unknown, boolean] {
    const stored = doc.slices[def.key];
    if (!isObj(stored) || typeof stored.v !== 'number' || !('d' in stored)) return [def.defaults(), true];
    if (stored.v === def.version) return [stored.d, false];
    if (stored.v < def.version && def.migrate) {
      try { return [def.migrate(clone(stored.d), stored.v), true]; } catch (err) {
        console.warn(`[profile] slice '${def.key}' migrate v${stored.v}→v${def.version} failed; reset`, err);
      }
    }
    return [def.defaults(), true];
  }

  function save(): void {
    timer = null;
    lastSaveOk = safeSet(key, JSON.stringify(doc));
  }

  function schedule(): void {
    if (timer !== null) return;
    timer = setTimeout(save, debounce);
  }

  function write(e: Entry, v: unknown, notify = true): void {
    e.value = v;
    doc.slices[e.def.key] = { v: e.def.version, d: v };
    schedule();
    if (notify) for (const fn of [...e.subs]) fn(v);
  }

  function reloadAll(): void {
    for (const e of entries.values()) {
      const [v] = resolve(e.def);
      e.value = v;
      doc.slices[e.def.key] = { v: e.def.version, d: v };
    }
    for (const e of entries.values()) for (const fn of [...e.subs]) fn(e.value);
  }

  const profile: Profile = {
    defineSlice<T>(def: SliceDef<T>): Slice<T> {
      if (entries.has(def.key)) throw new Error(`[profile] slice '${def.key}' defined twice`);
      const e: Entry = { def: def as SliceDef<unknown>, value: undefined, subs: new Set() };
      entries.set(def.key, e);
      const [v, changed] = resolve(e.def);
      if (changed) write(e, v, false);
      else e.value = v;
      return {
        get: () => e.value as Readonly<T>,
        update(fn) {
          const draft = clone(e.value) as T;
          fn(draft);
          write(e, draft);
        },
        replace(v) { write(e, clone(v)); },
        subscribe(fn) {
          const h = fn as (v: unknown) => void;
          e.subs.add(h);
          return () => { e.subs.delete(h); };
        },
      };
    },

    exportCode() {
      const body = toBase64Url(JSON.stringify(doc));
      return `${EXPORT_PREFIX}.${body}.${fnv1a(body)}`;
    },

    importCode(code) {
      const parts = code.trim().replace(/\s+/g, '').split('.');
      if (parts.length !== 3 || parts[0] !== EXPORT_PREFIX || !/^[A-Za-z0-9_-]+$/.test(parts[1]!)) return { ok: false, reason: 'format' };
      if (fnv1a(parts[1]!) !== parts[2]!.toLowerCase()) return { ok: false, reason: 'checksum' };
      let parsed: unknown;
      try { parsed = JSON.parse(fromBase64Url(parts[1]!)); } catch { return { ok: false, reason: 'format' }; }
      if (!isObj(parsed) || !isObj(parsed.slices)) return { ok: false, reason: 'format' };
      if (parsed.v !== 1) return { ok: false, reason: 'version' };
      doc = parsed as unknown as ProfileDoc;
      reloadAll();
      profile.flush();
      return { ok: true };
    },

    resetAll() {
      doc = freshDoc();
      reloadAll();
      profile.flush();
    },

    get persistent() { return storageAvailable && lastSaveOk; },

    flush() {
      if (timer !== null) clearTimeout(timer);
      save();
    },

    snapshot: () => clone(doc),
  };
  return profile;
}

// ---- flags slice (P1-0) ----------------------------------------------------

export interface Flags {
  /** True until the first boot has been recorded (main.ts emits app_boot, then clears it). */
  firstVisit: boolean;
  /** Set by P1-B when the first run's onboarding is over. */
  firstRunDone: boolean;
  /** Portrait "rotate for a wider view" chip dismissed. */
  rotateHintSeen: boolean;
}

/** Define the `flags` slice on a profile, migrating the legacy `sunscar.rotate-hint` key (removed afterwards). */
export function defineFlags(p: Profile): Slice<Flags> {
  const flags = p.defineSlice<Flags>({
    key: 'flags',
    version: 1,
    defaults: () => ({ firstVisit: true, firstRunDone: false, rotateHintSeen: false }),
  });
  const legacy = safeGet(LEGACY_ROTATE_HINT_KEY);
  if (legacy !== null) {
    if (legacy === '1' && !flags.get().rotateHintSeen) flags.update((f) => { f.rotateHintSeen = true; });
    safeRemove(LEGACY_ROTATE_HINT_KEY);
  }
  return flags;
}

// ---- singleton -------------------------------------------------------------

/** App-wide profile. Tests use createProfile() instead. */
export const profile: Profile = createProfile();
export const flags: Slice<Flags> = defineFlags(profile);

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('pagehide', () => profile.flush());
  document.addEventListener('visibilitychange', () => { if (document.hidden) profile.flush(); });
}
