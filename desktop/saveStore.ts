// Profile file store (ST-0 skeleton, docs/tech/STEAM.md §2.3; ST-A owns it). The renderer's storage.ts backing reads a
// synchronous snapshot at preload time and sends writes here. One JSON object of string values in
// `<dir>/profile.json`, written atomically (temp file, fsync, rename) with the previous good file kept as
// `profile.bak.json`. This directory is what Steam Auto-Cloud syncs.
import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs';
import { join } from 'node:path';

export interface SaveStore {
  snapshot(): Record<string, string>;
  set(key: string, value: string): void;
  remove(key: string): void;
  /** Write pending changes now (before quit). */
  flush(): void;
  readonly file: string;
}

/** Keys and values the renderer may store: bounded strings only. */
const MAX_KEY = 128;
const MAX_VALUE = 4 * 1024 * 1024;

export function cleanDoc(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return out;
  for (const [k, x] of Object.entries(v)) {
    if (typeof x === 'string' && k.length <= MAX_KEY && x.length <= MAX_VALUE) out[k] = x;
  }
  return out;
}

function readDoc(file: string): Record<string, string> | null {
  try { return cleanDoc(JSON.parse(readFileSync(file, 'utf8'))); } catch { return null; }
}

export function createSaveStore(dir: string, delayMs = 50): SaveStore {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'profile.json');
  const bak = join(dir, 'profile.bak.json');
  const doc: Record<string, string> = readDoc(file) ?? readDoc(bak) ?? {};
  let timer: ReturnType<typeof setTimeout> | null = null;
  let dirty = false;

  const write = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!dirty) return;
    dirty = false;
    const tmp = `${file}.tmp`;
    const fd = openSync(tmp, 'w');
    try {
      writeSync(fd, JSON.stringify(doc));
      fsyncSync(fd);
    } finally { closeSync(fd); }
    if (existsSync(file) && readDoc(file)) copyFileSync(file, bak);
    renameSync(tmp, file);
  };
  const schedule = () => {
    dirty = true;
    if (!timer) timer = setTimeout(() => { try { write(); } catch { /* retried on next change / flush */ dirty = true; } }, delayMs);
  };

  return {
    file,
    snapshot: () => ({ ...doc }),
    set(key, value) {
      if (typeof key !== 'string' || typeof value !== 'string' || key.length > MAX_KEY || value.length > MAX_VALUE) return;
      if (doc[key] === value) return;
      doc[key] = value;
      schedule();
    },
    remove(key) {
      if (typeof key !== 'string' || !Object.hasOwn(doc, key)) return;
      delete doc[key];
      schedule();
    },
    flush: write,
  };
}
