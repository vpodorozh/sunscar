// P1-A app-layer pieces: bests / run slices (persisted shapes, corrupt input, blocked storage) and the pure helpers.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBus } from '../../src/app/bus';
import { isReturningPlayer } from '../../src/app/features/coach';
import { defineBests, hasAnyBest, isRankedConfig, judgeBest, runKey } from '../../src/app/features/bests';
import { canSave, defineRun, hasResumableRun, isCleanGap, isRunSave, makeSave, savingEnabled } from '../../src/app/features/resume';
import { PROFILE_KEY, SAVE_DEBOUNCE_MS, createProfile } from '../../src/app/profile';
import { resetStorageForTests } from '../../src/app/storage';
import { deserialize } from '../../src/sim/serialize';
import { createGame } from '../../src/sim/state';
import { formatDelta, formatScore } from '../../src/ui/scoreCard';
import { MemoryStorage, ThrowingStorage, installStorage, removeStorage } from './fakeStorage';

let ls: MemoryStorage;
const mk = () => createProfile({ bus: createBus() });
const seed = (slices: Record<string, { v: number; d: unknown }>) => ls.setItem(PROFILE_KEY, JSON.stringify({ v: 1, slices }));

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

describe('bests', () => {
  it('phase 1 run key is scar:siege:veteran; phase 2 fields are picked up', () => {
    expect(runKey({ seed: 1 })).toBe('scar:siege:veteran');
    expect(runKey({ seed: 1, map: 'dunes', difficulty: 'warlord' } as never)).toBe('dunes:siege:warlord');
  });

  it('debug configs are unranked', () => {
    expect(isRankedConfig({ seed: 1 })).toBe(true);
    expect(isRankedConfig({ seed: 1, opening: 'firstRun' })).toBe(true);
    for (const c of [{ god: true }, { startWave: 5 }, { startMoney: 9000 }]) expect(isRankedConfig({ seed: 1, ...c })).toBe(false);
  });

  it('judgeBest: first run is a new best; higher beats; equal or lower keeps the stored one', () => {
    expect(judgeBest(undefined, 100, 'D', 3, 1)).toEqual({ previousBest: null, isNewBest: true, store: { score: 100, grade: 'D', wave: 3, at: 1 } });
    const prev = { score: 500, grade: 'C', wave: 11, at: 0 };
    expect(judgeBest(prev, 600, 'B', 20, 2)).toMatchObject({ previousBest: 500, isNewBest: true, store: { score: 600 } });
    expect(judgeBest(prev, 500, 'B', 20, 2)).toMatchObject({ isNewBest: false, store: null });
    expect(judgeBest(prev, 10, 'D', 2, 2)).toMatchObject({ previousBest: 500, isNewBest: false, store: null });
  });

  it('slice round-trips through storage', () => {
    const b = defineBests({ profile: mk() });
    expect(b.get()).toEqual({});
    b.update((d) => { d['scar:siege:veteran'] = { score: 1234, grade: 'C', wave: 12, at: 5 }; });
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS + 1);
    expect(defineBests({ profile: mk() }).get()).toEqual({ 'scar:siege:veteran': { score: 1234, grade: 'C', wave: 12, at: 5 } });
  });

  it('corrupt stored entries: a malformed slice resets; a stored older version is sanitized by migrate', () => {
    seed({ bests: { v: 1, d: 'nonsense' } as never });
    expect(defineBests({ profile: mk() }).get()).toEqual({});
    resetStorageForTests();
    seed({ bests: { v: 1, d: { ok: { score: 5, grade: 'C', wave: 9, at: 1 }, bad: { score: null } } } });
    expect(defineBests({ profile: mk() }).get()).toEqual({ ok: { score: 5, grade: 'C', wave: 9, at: 1 } });
    resetStorageForTests();
    seed({ bests: { v: 0, d: { a: { score: 7, grade: 'D' }, b: { score: 'x' }, c: null } } });
    expect(defineBests({ profile: mk() }).get()).toEqual({ a: { score: 7, grade: 'D', wave: 0, at: 0 } });
    resetStorageForTests();
    seed({ bests: { nope: true } as never });
    expect(defineBests({ profile: mk() }).get()).toEqual({});
  });

  it('works with blocked storage (memory only)', () => {
    installStorage(new ThrowingStorage());
    resetStorageForTests();
    const p = mk();
    const b = defineBests({ profile: p });
    b.update((d) => { d.k = { score: 1, grade: 'D', wave: 1, at: 1 }; });
    expect(b.get().k!.score).toBe(1);
    expect(p.persistent).toBe(false);
  });
});

describe('run autosave', () => {
  const playing = () => {
    const s = createGame({ seed: 9 });
    s.phase = 'playing'; s.wave = 3; s.countdown = 12; s.money = 321;
    return s;
  };

  it('makeSave carries a restorable state', () => {
    const s = playing();
    const save = makeSave(s, 42);
    expect(isRunSave(save)).toBe(true);
    expect(save).toMatchObject({ v: 1, savedAt: 42, wave: 3, runKey: 'scar:siege:veteran' });
    expect(deserialize(save.state)).toEqual(s);
  });

  it('only unfinished runs are saveable; clean gap detection', () => {
    const s = playing();
    expect(canSave(s)).toBe(true);
    expect(isCleanGap(s)).toBe(true);
    s.spawners.push({ wave: 3, group: { type: 'raider', count: 1, interval: 1, delay: 0, lanes: ['A'] }, spawned: 0, timer: 0 });
    expect(isCleanGap(s)).toBe(false);
    for (const ph of ['menu', 'countdown', 'won', 'lost'] as const) expect(canSave({ ...s, phase: ph })).toBe(false);
  });

  it('isRunSave rejects foreign shapes', () => {
    for (const v of [null, 1, 'x', {}, { v: 2, savedAt: 1, wave: 1, runKey: 'k', state: '' }, { v: 1, savedAt: 1, wave: 1, runKey: 'k' }]) expect(isRunSave(v)).toBe(false);
  });

  it('saving is off for autoplay and for ?test unless resume=1', () => {
    expect(savingEnabled({ autoplay: false, test: false }, '')).toBe(true);
    expect(savingEnabled({ autoplay: true, test: false }, '?resume=1')).toBe(false);
    expect(savingEnabled({ autoplay: false, test: true }, '?test')).toBe(false);
    expect(savingEnabled({ autoplay: false, test: true }, '?test&resume=1')).toBe(true);
    expect(savingEnabled({ autoplay: false, test: true }, '?test&resume=0')).toBe(false);
  });

  it('run slice defaults to null, persists a save, and clears', () => {
    const r = defineRun({ profile: mk() });
    expect(r.get()).toBeNull();
    r.replace(makeSave(playing(), 1));
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS + 1);
    const r2 = defineRun({ profile: mk() });
    expect(isRunSave(r2.get())).toBe(true);
    r2.replace(null);
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS + 1);
    expect(defineRun({ profile: mk() }).get()).toBeNull();
  });

  it('a newer stored run version resets to null', () => {
    seed({ run: { v: 99, d: { anything: true } } });
    expect(defineRun({ profile: mk() }).get()).toBeNull();
  });
});

describe('score formatting', () => {
  it('groups digits and signs deltas', () => {
    expect(formatScore(48210)).toBe('48\u202F210');
    expect(formatScore(0)).toBe('0');
    expect(formatDelta(1250)).toBe('+1\u202F250');
    expect(formatDelta(-3400)).toBe('\u22123\u202F400');
  });
});

describe('read accessors for other features (onboarding)', () => {
  it('defineRun / defineBests are idempotent per profile (any feature order)', () => {
    const p = mk();
    expect(defineRun({ profile: p })).toBe(defineRun({ profile: p }));
    expect(defineBests({ profile: p })).toBe(defineBests({ profile: p }));
  });

  it('a fresh profile is a first-time player; a resumable save or a stored best makes a returning one', () => {
    const p = mk();
    expect(hasResumableRun({ profile: p })).toBe(false);
    expect(hasAnyBest({ profile: p })).toBe(false);
    expect(isReturningPlayer({ profile: p })).toBe(false);

    const s = createGame({ seed: 9 });
    s.phase = 'playing'; s.wave = 2; s.countdown = 10;
    defineRun({ profile: p }).replace(makeSave(s, 1));
    expect(hasResumableRun({ profile: p })).toBe(true);
    expect(isReturningPlayer({ profile: p })).toBe(true);

    // a save of a finished run is not resumable
    defineRun({ profile: p }).replace(makeSave({ ...s, phase: 'lost' }, 2));
    expect(hasResumableRun({ profile: p })).toBe(false);

    const q = mk();
    defineBests({ profile: q }).update((d) => { d['scar:siege:veteran'] = { score: 10, grade: 'D', wave: 2, at: 1 }; });
    expect(isReturningPlayer({ profile: q })).toBe(true);
  });
});
