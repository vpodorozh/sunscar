// Safe localStorage (PHASE1 P1-0). The only module allowed to touch `localStorage` (tests/unit/storage-usage.test.ts).
// Every call is wrapped in try/catch; when storage is blocked (private mode, sandboxed iframe, quota) values live in
// an in-memory map for the session so the game behaves the same, it just forgets on reload.
// ST-0 backing seam (STEAM.md §2.3): the desktop shell's preload installs `globalThis.__sunscarStore` (same
// getItem / setItem / removeItem shape, backed by a save file); when present it is preferred over localStorage.

interface BackingStore { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

const memory = new Map<string, string>();

function probe(): BackingStore | null {
  try {
    const g = globalThis as { localStorage?: BackingStore; __sunscarStore?: BackingStore };
    const ls = g.__sunscarStore ?? g.localStorage;
    if (!ls) return null;
    const k = '__sunscar_probe__';
    ls.setItem(k, '1');
    ls.removeItem(k);
    return ls;
  } catch {
    return null;
  }
}

let backing: BackingStore | null = probe();

/** True when values persist across reloads. */
export let storageAvailable: boolean = backing !== null;

export function safeGet(key: string): string | null {
  if (memory.has(key)) return memory.get(key)!;
  if (!backing) return null;
  try { return backing.getItem(key); } catch { return null; }
}

/** Returns false when blocked or over quota; the value is still kept in memory for this session. */
export function safeSet(key: string, value: string): boolean {
  if (backing) {
    try {
      backing.setItem(key, value);
      memory.delete(key);
      return true;
    } catch { /* quota or blocked: fall through to memory */ }
  }
  memory.set(key, value);
  return false;
}

export function safeRemove(key: string): void {
  memory.delete(key);
  if (!backing) return;
  try { backing.removeItem(key); } catch { /* blocked */ }
}

/** Test seam: re-probe `globalThis.__sunscarStore` / `localStorage` and clear the memory fallback. */
export function resetStorageForTests(): void {
  memory.clear();
  backing = probe();
  storageAvailable = backing !== null;
}
