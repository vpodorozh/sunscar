import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProfile, PROFILE_KEY } from '../../src/app/profile';
import { createSettings, defaultSettings } from '../../src/app/settings';
import { resetStorageForTests } from '../../src/app/storage';
import { MemoryStorage, installStorage, removeStorage } from './fakeStorage';

let ls: MemoryStorage;
beforeEach(() => { ls = new MemoryStorage(); installStorage(ls); resetStorageForTests(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); removeStorage(); resetStorageForTests(); });

describe('settings', () => {
  it('defaults', () => {
    const s = createSettings(createProfile(), false);
    expect(s.get()).toEqual({ master: 1, music: 1, sfx: 1, shake: 1, flash: 'full', hitstop: true, damageNumbers: true, quality: 'auto', speed: 1,
      uiScale: 'auto', renderScale: 1, padDeadzone: 0.18, padCursorSpeed: 1, padInvertY: false, padVibration: false,
    });
  });

  it('reduced-motion defaults apply on first creation', () => {
    const s = createSettings(createProfile(), true);
    expect(s.get()).toMatchObject({ shake: 0, flash: 'reduced', hitstop: false });
  });

  it('reduced-motion defaults do not override stored settings', () => {
    const p = createProfile();
    const s = createSettings(p, false);
    s.set('shake', 0.5);
    p.flush();
    const again = createSettings(createProfile(), true);
    expect(again.get()).toMatchObject({ shake: 0.5, flash: 'full', hitstop: true });
  });

  it('the first creation is persisted (so later OS changes do not flip stored values)', () => {
    const p = createProfile();
    createSettings(p, true);
    p.flush();
    expect(JSON.parse(ls.getItem(PROFILE_KEY)!).slices.settings.d.shake).toBe(0);
  });

  it('subscription fires with the changed key; null on reset', () => {
    const p = createProfile();
    const s = createSettings(p, false);
    const keys: (string | null)[] = [];
    s.subscribe((v, k) => keys.push(k === 'shake' ? `shake=${v.shake}` : k));
    s.set('shake', 0.25);
    s.set('shake', 0.25); // unchanged: no notification
    s.set('speed', 2);
    p.resetAll();
    expect(keys).toEqual(['shake=0.25', 'speed', null]);
    expect(s.get()).toEqual(defaultSettings(false));
  });

  it('sanitizes stored junk', () => {
    ls.setItem(PROFILE_KEY, JSON.stringify({ v: 1, slices: { settings: { v: 1, d: { shake: 7, flash: 'x', speed: 3, master: 0.5 } } } }));
    const s = createSettings(createProfile(), false);
    expect(s.get()).toMatchObject({ shake: 1, flash: 'full', speed: 1, master: 0.5, quality: 'auto' });
  });
});
