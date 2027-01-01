import { afterEach, describe, expect, it } from 'vitest';
import * as storage from '../../src/app/storage';
import { MemoryStorage, ThrowingStorage, installStorage, removeStorage } from './fakeStorage';

afterEach(() => { removeStorage(); storage.resetStorageForTests(); });

describe('storage', () => {
  it('reads and writes through a working localStorage', () => {
    const ls = new MemoryStorage();
    installStorage(ls);
    storage.resetStorageForTests();
    expect(storage.storageAvailable).toBe(true);
    expect(storage.safeSet('k', 'v')).toBe(true);
    expect(ls.getItem('k')).toBe('v');
    expect(storage.safeGet('k')).toBe('v');
    storage.safeRemove('k');
    expect(storage.safeGet('k')).toBeNull();
  });

  it('falls back to memory when localStorage throws', () => {
    installStorage(new ThrowingStorage());
    storage.resetStorageForTests();
    expect(storage.storageAvailable).toBe(false);
    expect(storage.safeGet('k')).toBeNull();
    expect(storage.safeSet('k', 'v')).toBe(false);
    expect(storage.safeGet('k')).toBe('v');
    storage.safeRemove('k');
    expect(storage.safeGet('k')).toBeNull();
  });

  it('falls back to memory when there is no localStorage at all', () => {
    removeStorage();
    storage.resetStorageForTests();
    expect(storage.storageAvailable).toBe(false);
    expect(storage.safeSet('a', '1')).toBe(false);
    expect(storage.safeGet('a')).toBe('1');
  });

  it('keeps a value in memory when a write hits the quota', () => {
    const ls = new MemoryStorage();
    installStorage(ls);
    storage.resetStorageForTests();
    ls.setItem = () => { throw new Error('QuotaExceededError'); };
    expect(storage.safeSet('big', 'x')).toBe(false);
    expect(storage.safeGet('big')).toBe('x');
  });
});
