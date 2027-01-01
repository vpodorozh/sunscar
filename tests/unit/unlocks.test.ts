// P2-C unlock gate: defaults (swarm / blackout free, other mutators locked), perks and palettes by purchase, unknown
// ids open.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buyPerk, buyUnlock, FREE_MUTATORS } from '../../src/app/arsenal';
import { createBus } from '../../src/app/bus';
import { createProfile } from '../../src/app/profile';
import { grantCores } from '../../src/app/slices/arsenal';
import { resetStorageForTests } from '../../src/app/storage';
import { isUnlocked } from '../../src/app/unlocks';
import { MUTATOR_IDS } from '../../src/sim/ids';
import { MemoryStorage, installStorage, removeStorage } from './fakeStorage';

beforeEach(() => { installStorage(new MemoryStorage()); resetStorageForTests(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); removeStorage(); });

describe('isUnlocked', () => {
  it('defaults without a profile: swarm + blackout open, the other mutators locked', () => {
    expect(isUnlocked('swarm')).toBe(true);
    expect(isUnlocked('blackout')).toBe(true);
    expect(isUnlocked('glass')).toBe(false);
    for (const id of MUTATOR_IDS) expect(isUnlocked(id), id).toBe(FREE_MUTATORS.includes(id));
  });

  it('perks and palettes locked until bought; default palette open; unknown ids open', () => {
    expect(isUnlocked('veins')).toBe(false);
    expect(isUnlocked('default')).toBe(true);
    expect(isUnlocked('cobalt')).toBe(false);
    expect(isUnlocked('scar')).toBe(true);
    expect(isUnlocked('railDriver')).toBe(true);
  });

  it('reads the profile ledger after purchases', () => {
    const bus = createBus();
    const p = createProfile({ bus });
    expect(isUnlocked('glass', p)).toBe(false);
    grantCores(p, bus, 500, 'test');
    expect(buyUnlock(p, bus, 'glass').ok).toBe(true);
    expect(buyPerk(p, bus, 'veins').ok).toBe(true);
    expect(buyUnlock(p, bus, 'cobalt').ok).toBe(true);
    expect(isUnlocked('glass', p)).toBe(true);
    expect(isUnlocked('veins', p)).toBe(true);
    expect(isUnlocked('cobalt', p)).toBe(true);
    expect(isUnlocked('ironclad', p)).toBe(false);
  });
});
