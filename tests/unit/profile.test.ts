import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBus } from '../../src/app/bus';
import {
  CORRUPT_KEY, LEGACY_ROTATE_HINT_KEY, PROFILE_KEY, SAVE_DEBOUNCE_MS, createProfile, defineFlags, fnv1a,
} from '../../src/app/profile';
import { resetStorageForTests } from '../../src/app/storage';
import { MemoryStorage, ThrowingStorage, installStorage, removeStorage } from './fakeStorage';

let ls: MemoryStorage;
const stored = () => JSON.parse(ls.getItem(PROFILE_KEY)!);

beforeEach(() => {
  ls = new MemoryStorage();
  installStorage(ls);
  resetStorageForTests();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  removeStorage();
  resetStorageForTests();
});

interface Counter { n: number }
const counterDef = { key: 'counters' as const, version: 1, defaults: (): Counter => ({ n: 0 }) };

describe('profile', () => {
  it('round-trips a slice through storage (debounced save)', () => {
    const p = createProfile();
    const c = p.defineSlice(counterDef);
    c.update((d) => { d.n = 5; });
    expect(c.get().n).toBe(5);
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS + 1);
    expect(stored()).toEqual({ v: 1, slices: { counters: { v: 1, d: { n: 5 } } } });
    const p2 = createProfile();
    expect(p2.defineSlice(counterDef).get().n).toBe(5);
  });

  it('flush writes synchronously', () => {
    const p = createProfile();
    p.defineSlice(counterDef).replace({ n: 9 });
    p.flush();
    expect(stored().slices.counters.d).toEqual({ n: 9 });
  });

  it('isolates slices and rejects a duplicate key', () => {
    const p = createProfile();
    const a = p.defineSlice(counterDef);
    const b = p.defineSlice({ key: 'coach', version: 1, defaults: () => ({ done: false }) });
    a.update((d) => { d.n = 1; });
    expect(b.get()).toEqual({ done: false });
    expect(() => p.defineSlice(counterDef)).toThrow();
  });

  it('update works on a copy (the previous value is not mutated)', () => {
    const p = createProfile();
    const a = p.defineSlice(counterDef);
    const before = a.get();
    a.update((d) => { d.n = 2; });
    expect(before.n).toBe(0);
  });

  it('migrates a slice from v1 to v2', () => {
    ls.setItem(PROFILE_KEY, JSON.stringify({ v: 1, slices: { counters: { v: 1, d: { runs: 4 } } } }));
    const p = createProfile();
    const c = p.defineSlice<{ n: number; wins: number }>({
      key: 'counters', version: 2, defaults: () => ({ n: 0, wins: 0 }),
      migrate: (old, from) => {
        expect(from).toBe(1);
        return { n: (old as { runs: number }).runs, wins: 0 };
      },
    });
    expect(c.get()).toEqual({ n: 4, wins: 0 });
    p.flush();
    expect(stored().slices.counters).toEqual({ v: 2, d: { n: 4, wins: 0 } });
  });

  it('a failing migrate resets only that slice', () => {
    ls.setItem(PROFILE_KEY, JSON.stringify({ v: 1, slices: { counters: { v: 1, d: {} }, coach: { v: 1, d: { done: true } } } }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const p = createProfile();
    const c = p.defineSlice({ ...counterDef, version: 2, migrate: () => { throw new Error('bad'); } });
    const coach = p.defineSlice({ key: 'coach', version: 1, defaults: () => ({ done: false }) });
    expect(c.get()).toEqual({ n: 0 });
    expect(coach.get()).toEqual({ done: true });
    warn.mockRestore();
  });

  it('preserves unknown slice keys', () => {
    ls.setItem(PROFILE_KEY, JSON.stringify({ v: 1, slices: { future: { v: 3, d: { x: 1 } } } }));
    const p = createProfile();
    p.defineSlice(counterDef).update((d) => { d.n = 1; });
    p.flush();
    expect(stored().slices.future).toEqual({ v: 3, d: { x: 1 } });
  });

  it('corrupt JSON → fresh doc, corrupt copy kept, bus notified', () => {
    ls.setItem(PROFILE_KEY, '{not json');
    const bus = createBus();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const p = createProfile({ bus });
    warn.mockRestore();
    expect(ls.getItem(CORRUPT_KEY)).toBe('{not json');
    expect(bus.recent()).toContainEqual({ e: 'screen', id: 'profile-reset' });
    expect(p.defineSlice(counterDef).get()).toEqual({ n: 0 });
  });

  it('wrong top-level shape is treated as corrupt', () => {
    ls.setItem(PROFILE_KEY, JSON.stringify({ v: 7, stuff: [] }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    createProfile({ bus: createBus() });
    warn.mockRestore();
    expect(ls.getItem(CORRUPT_KEY)).toContain('stuff');
  });

  it('migrates the legacy rotate-hint key into flags and removes it', () => {
    ls.setItem(LEGACY_ROTATE_HINT_KEY, '1');
    const p = createProfile();
    const flags = defineFlags(p);
    expect(flags.get()).toEqual({ firstVisit: true, firstRunDone: false, rotateHintSeen: true });
    expect(ls.getItem(LEGACY_ROTATE_HINT_KEY)).toBeNull();
    p.flush();
    expect(createProfile().defineSlice({ key: 'flags', version: 1, defaults: () => ({}) }).get()).toMatchObject({ rotateHintSeen: true });
  });

  it('export → import restores the document', () => {
    const p = createProfile();
    const c = p.defineSlice(counterDef);
    const flags = defineFlags(p);
    c.update((d) => { d.n = 42; });
    flags.update((f) => { f.rotateHintSeen = true; });
    const code = p.exportCode();
    expect(code.startsWith('SSC1.')).toBe(true);
    p.resetAll();
    expect(c.get().n).toBe(0);
    expect(flags.get().rotateHintSeen).toBe(false);
    expect(p.importCode(code)).toEqual({ ok: true });
    expect(c.get().n).toBe(42);
    expect(flags.get().rotateHintSeen).toBe(true);
    expect(stored().slices.counters.d).toEqual({ n: 42 });
  });

  it('export handles non-ASCII data', () => {
    const p = createProfile();
    const s = p.defineSlice({ key: 'locale', version: 1, defaults: () => ({ name: 'Ü — ☀' }) });
    const code = p.exportCode();
    p.resetAll();
    s.replace({ name: 'x' });
    expect(p.importCode(code)).toEqual({ ok: true });
    expect(s.get().name).toBe('Ü — ☀');
  });

  it('rejects bad codes', () => {
    const p = createProfile();
    const code = p.exportCode();
    const [pre, body, sum] = code.split('.');
    expect(p.importCode('hello')).toEqual({ ok: false, reason: 'format' });
    expect(p.importCode(`XXX1.${body}.${sum}`)).toEqual({ ok: false, reason: 'format' });
    const tampered = body!.slice(0, -2) + (body!.endsWith('A') ? 'BB' : 'AA');
    expect(p.importCode(`${pre}.${tampered}.${sum}`)).toEqual({ ok: false, reason: 'checksum' });
    const v2 = Buffer.from(JSON.stringify({ v: 2, slices: {} })).toString('base64url');
    expect(p.importCode(`SSC1.${v2}.${fnv1a(v2)}`)).toEqual({ ok: false, reason: 'version' });
    const junk = Buffer.from('not json').toString('base64url');
    expect(p.importCode(`SSC1.${junk}.${fnv1a(junk)}`)).toEqual({ ok: false, reason: 'format' });
  });

  it('resetAll notifies subscribers with defaults', () => {
    const p = createProfile();
    const c = p.defineSlice(counterDef);
    c.update((d) => { d.n = 3; });
    const seen: number[] = [];
    c.subscribe((v) => seen.push(v.n));
    p.resetAll();
    expect(seen).toEqual([0]);
    expect(stored().slices.counters.d).toEqual({ n: 0 });
  });

  it('is not persistent when storage is blocked, but still works in memory', () => {
    installStorage(new ThrowingStorage());
    resetStorageForTests();
    const p = createProfile();
    const c = p.defineSlice(counterDef);
    c.update((d) => { d.n = 1; });
    p.flush();
    expect(p.persistent).toBe(false);
    expect(c.get().n).toBe(1);
  });

  it('snapshot is a deep copy', () => {
    const p = createProfile();
    p.defineSlice(counterDef).update((d) => { d.n = 1; });
    const snap = p.snapshot();
    (snap.slices.counters!.d as Counter).n = 99;
    expect(p.snapshot().slices.counters!.d).toEqual({ n: 1 });
  });
});
