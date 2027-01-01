// P4-C `rivals` slice: v1 defaults, sanitizing stored / imported data, cap and grouping, blocked storage.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBus } from '../../src/app/bus';
import { createProfile } from '../../src/app/profile';
import { RIVALS_CAP, addRival, groupRivals, rivalKey, rivalsSlice, sanitizeRivals, type RivalEntry } from '../../src/app/slices/rivals';
import { resetStorageForTests } from '../../src/app/storage';
import { MemoryStorage, installStorage, removeStorage } from './fakeStorage';

const entry = (i: number, patch: Partial<RivalEntry> = {}): RivalEntry => ({
  id: i.toString(16).padStart(8, '0'), key: 'map:scar', map: 'scar', length: 'siege', difficulty: 'veteran', mutators: [], perks: [],
  score: 1000 + i, grade: 'B', wave: 20, won: true, at: 1_800_000_000_000 + i, code: 'AQABAAAAAAAA', ...patch,
});

beforeEach(() => {
  installStorage(new MemoryStorage());
  resetStorageForTests();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  removeStorage();
});

describe('rivals slice', () => {
  it('v1 defaults and a memoised accessor', () => {
    const p = createProfile({ bus: createBus() });
    expect(rivalsSlice(p)).toBe(rivalsSlice(p));
    expect(rivalsSlice(p).get()).toEqual({ entries: [] });
  });

  it('keys per daily and per map', () => {
    expect(rivalKey('glasspan', undefined)).toBe('map:glasspan');
    expect(rivalKey('glasspan', 4)).toBe('daily:4');
    expect(rivalKey('gen', undefined, 7)).toBe('op:7');
    expect(sanitizeRivals({ entries: [{ id: '0000000a', key: 'op:7', map: 'scar', length: 'siege', difficulty: 'veteran', score: 5, perks: ['veins'] }] }).entries[0]!.perks).toEqual([]);
    expect(sanitizeRivals({ entries: [{ id: '0000000a', key: 'op:<b>', map: 'scar', length: 'siege', difficulty: 'veteran', score: 5 }] }).entries).toEqual([]);
  });

  it('sanitize drops hostile or malformed entries and keeps valid ones', () => {
    const good = entry(1);
    const out = sanitizeRivals({
      entries: [
        good,
        { ...entry(2), id: '<img src=x onerror=alert(1)>' },
        { ...entry(3), key: 'map:atlantis' },
        { ...entry(4), map: 'atlantis' },
        { ...entry(5), score: Number.NaN },
        { ...entry(6), length: 'marathon' },
        { ...entry(7), grade: '<b>', code: 'javascript:alert(1)', mutators: ['swarm', 'evil'], wave: -5, at: 1e20, won: 'yes' },
        { ...good }, // duplicate id
        'junk', null, 42,
      ],
    });
    expect(out.entries.map((e) => e.id)).toEqual([entry(7).id, good.id]);
    const seven = out.entries[0]!;
    expect(seven).toMatchObject({ grade: 'D', code: '', mutators: ['swarm'], wave: 0, won: false });
    expect(sanitizeRivals('nope')).toEqual({ entries: [] });
    expect(sanitizeRivals({ entries: 'nope' })).toEqual({ entries: [] });
  });

  it('perks: kept (known ids only) for map entries, forced empty for daily entries', () => {
    const out = sanitizeRivals({ entries: [
      entry(1, { perks: ['veins', 'evil' as never, 'breech'] }),
      entry(2, { key: 'daily:3', perks: ['veins'] }),
    ] });
    expect(out.entries.find((e) => e.id === entry(1).id)!.perks).toEqual(['veins', 'breech']);
    expect(out.entries.find((e) => e.id === entry(2).id)!.perks).toEqual([]);
  });

  it('addRival replaces by id, keeps newest first, caps at RIVALS_CAP', () => {
    let d = { entries: [] as RivalEntry[] };
    for (let i = 0; i < RIVALS_CAP + 10; i++) d = addRival(d, entry(i));
    expect(d.entries).toHaveLength(RIVALS_CAP);
    expect(d.entries[0]!.id).toBe(entry(RIVALS_CAP + 9).id);
    d = addRival(d, entry(RIVALS_CAP + 9, { score: 5, at: 1_900_000_000_000 }));
    expect(d.entries).toHaveLength(RIVALS_CAP);
    expect(d.entries[0]!.score).toBe(5);
  });

  it('groups by key, best score first', () => {
    const d = { entries: [entry(1, { score: 10 }), entry(2, { key: 'daily:3', score: 50 }), entry(3, { score: 30 })] };
    const g = groupRivals(d);
    expect(g.map((x) => x.key)).toEqual(['map:scar', 'daily:3']);
    expect(g[0]!.entries.map((e) => e.score)).toEqual([30, 10]);
  });

  it('persists and survives a reload; blocked storage still works in memory', () => {
    const p = createProfile({ bus: createBus() });
    rivalsSlice(p).update((d) => { d.entries = [entry(1)]; });
    vi.runAllTimers();
    const q = createProfile({ bus: createBus() });
    expect(rivalsSlice(q).get().entries).toEqual([entry(1)]);
    removeStorage();
    resetStorageForTests();
    const r = createProfile({ bus: createBus(), storageKey: 'blocked' });
    rivalsSlice(r).update((d) => { d.entries = [entry(2)]; });
    expect(rivalsSlice(r).get().entries).toEqual([entry(2)]);
  });
});
