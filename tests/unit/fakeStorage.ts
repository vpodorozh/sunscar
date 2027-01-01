// In-memory localStorage stand-ins for storage/profile tests (vitest runs in Node, which has no localStorage).
export class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string): string | null { return this.data.has(k) ? this.data.get(k)! : null; }
  setItem(k: string, v: string): void { this.data.set(k, String(v)); }
  removeItem(k: string): void { this.data.delete(k); }
}

export class ThrowingStorage {
  getItem(): string | null { throw new Error('SecurityError'); }
  setItem(): void { throw new Error('SecurityError'); }
  removeItem(): void { throw new Error('SecurityError'); }
}

export function installStorage(s: unknown): void {
  (globalThis as { localStorage?: unknown }).localStorage = s;
}

export function removeStorage(): void {
  delete (globalThis as { localStorage?: unknown }).localStorage;
}
