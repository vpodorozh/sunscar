import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createProfile, PROFILE_KEY } from '../../src/app/profile';
import { localeSlice } from '../../src/app/slices/locale';
import { resetStorageForTests } from '../../src/app/storage';
import { MemoryStorage, installStorage, removeStorage } from './fakeStorage';

let ls: MemoryStorage;
beforeEach(() => { ls = new MemoryStorage(); installStorage(ls); resetStorageForTests(); });
afterEach(() => { removeStorage(); resetStorageForTests(); });

const stored = (v: number, pref: string) =>
  ls.setItem(PROFILE_KEY, JSON.stringify({ v: 1, slices: { locale: { v, d: { pref, portal: null } } } }));

describe('locale default (release review #1 S4)', () => {
  it('a new profile starts in English', () => {
    expect(localeSlice(createProfile()).get().pref).toBe('en');
  });
  it('a v1 AUTO (the old default) becomes English; a v1 choice and a v2 AUTO are kept', () => {
    stored(1, 'auto');
    expect(localeSlice(createProfile()).get().pref).toBe('en');
    stored(1, 'de');
    expect(localeSlice(createProfile()).get().pref).toBe('de');
    stored(2, 'auto');
    expect(localeSlice(createProfile()).get().pref).toBe('auto');
  });
});
