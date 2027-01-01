// P2-A phase-2 profile slice accessors: shared handles (any package, any order), v1 defaults, grantCores.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBus } from '../../src/app/bus';
import { createProfile } from '../../src/app/profile';
import { arsenalSlice, grantCores } from '../../src/app/slices/arsenal';
import { dailySlice } from '../../src/app/slices/daily';
import { featsSlice } from '../../src/app/slices/feats';
import { DEFAULT_LAST_RUN, lastRunSlice } from '../../src/app/slices/lastRun';
import { medalCell, medalsSlice } from '../../src/app/slices/medals';
import { isUnlocked } from '../../src/app/unlocks';
import { resetStorageForTests } from '../../src/app/storage';
import { MemoryStorage, installStorage, removeStorage } from './fakeStorage';

beforeEach(() => {
  installStorage(new MemoryStorage());
  resetStorageForTests();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  removeStorage();
});

describe('phase-2 slices', () => {
  it('accessors are memoised per profile (second caller gets the same handle, no double-define throw)', () => {
    const p = createProfile({ bus: createBus() });
    expect(medalsSlice(p)).toBe(medalsSlice(p));
    expect(arsenalSlice(p)).toBe(arsenalSlice(p));
    const q = createProfile({ bus: createBus(), storageKey: 'other' });
    expect(medalsSlice(q)).not.toBe(medalsSlice(p));
  });

  it('v1 defaults', () => {
    const p = createProfile({ bus: createBus() });
    expect(medalsSlice(p).get()).toEqual({ cells: {} });
    expect(lastRunSlice(p).get()).toEqual(DEFAULT_LAST_RUN);
    expect(arsenalSlice(p).get()).toEqual({ cores: 0, earned: 0, perks: [], equipped: [], slots: 1, unlocked: [], palette: 'default' });
    expect(featsSlice(p).get()).toEqual({ unlocked: {}, progress: {} });
    expect(dailySlice(p).get()).toEqual({ history: {}, streak: 0, best: 0, lastScored: null, graceUsed: null });
    expect(medalCell('scar', 'skirmish', 'veteran')).toBe('scar:skirmish:veteran');
  });

  it('grantCores adds, spends, refuses overdraft and non-integers, emits cores_changed', () => {
    const bus = createBus();
    const p = createProfile({ bus });
    expect(grantCores(p, bus, 20, 'daily')).toBe(true);
    expect(grantCores(p, bus, -25, 'purchase')).toBe(false);
    expect(grantCores(p, bus, 1.5, 'run')).toBe(false);
    expect(grantCores(p, bus, -5, 'purchase')).toBe(true);
    expect(arsenalSlice(p).get()).toMatchObject({ cores: 15, earned: 20 });
    expect(bus.recent().filter((e) => e.e === 'cores_changed')).toEqual([
      { e: 'cores_changed', delta: 20, total: 20, reason: 'daily' },
      { e: 'cores_changed', delta: -5, total: 15, reason: 'purchase' },
    ]);
  });

  it('unlock gate (P2-C filled the stub): swarm open, glass locked by default', () => {
    expect(isUnlocked('swarm')).toBe(true);
    expect(isUnlocked('glass')).toBe(false);
  });
});
