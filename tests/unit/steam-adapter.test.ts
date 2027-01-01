// ST-A steam adapter and achievements feature (docs/tech/STEAM.md §2.2 / §2.4): the combined host pause (overlay +
// focus loss), and feats → unlockAchievement at boot, on feat_unlocked and on profile changes (import, cloud sync).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBus } from '../../src/app/bus';
import type { DesktopBridge } from '../../src/app/desktop/bridge';
import { installAchievements } from '../../src/app/features/steam-achievements';
import { createPauseHold, createSteam } from '../../src/app/portal/steam';
import { nonePortal } from '../../src/app/portal/none';
import type { PortalAdapter } from '../../src/app/portal/types';
import { createProfile } from '../../src/app/profile';
import { featsSlice } from '../../src/app/slices/feats';
import * as storage from '../../src/app/storage';
import { MemoryStorage, installStorage, removeStorage } from './fakeStorage';

const g = globalThis as Record<string, unknown>;
afterEach(() => {
  delete g.sunscarDesktop;
  removeStorage();
  storage.resetStorageForTests();
  vi.useRealTimers();
});

describe('createPauseHold', () => {
  it('pauses on the first source and resumes only when neither holds', () => {
    const out: boolean[] = [];
    const hold = createPauseHold((p) => out.push(p));
    hold('overlay', true);
    hold('focus', true);
    hold('overlay', false); // window still unfocused: stay paused
    expect(out).toEqual([true]);
    hold('focus', false);
    expect(out).toEqual([true, false]);
    hold('focus', false);
    hold('overlay', true);
    hold('overlay', true);
    hold('overlay', false);
    expect(out).toEqual([true, false, true, false]);
  });
});

describe('steam adapter host pause over the bridge', () => {
  it('combines overlay and focus-loss events', () => {
    let overlay: (o: boolean) => void = () => {};
    let focus: (l: boolean) => void = () => {};
    g.sunscarDesktop = {
      steam: { onOverlay: (cb: (o: boolean) => void) => { overlay = cb; } },
      app: { onFocusLost: (cb: (l: boolean) => void) => { focus = cb; } },
    } as unknown as DesktopBridge;
    const seen: boolean[] = [];
    createSteam().onHostPause((p) => seen.push(p));
    overlay(true);
    focus(true);
    overlay(false);
    focus(false);
    expect(seen).toEqual([true, false]);
  });
});

function recorder(achievements = true): PortalAdapter & { unlocked: string[] } {
  const unlocked: string[] = [];
  return { ...nonePortal, capabilities: { ...nonePortal.capabilities, achievements }, unlockAchievement: (id) => unlocked.push(id), unlocked };
}

describe('installAchievements', () => {
  const setup = () => {
    vi.useFakeTimers();
    installStorage(new MemoryStorage());
    storage.resetStorageForTests();
    return { bus: createBus(), profile: createProfile() };
  };

  it('re-sends stored feats at boot, then new ones from the bus, each once', () => {
    const { bus, profile } = setup();
    featsSlice(profile).update((d) => { d.unlocked.untouched = 1; d.unlocked.daily = 2; });
    const a = recorder();
    installAchievements(bus, profile, a);
    expect(a.unlocked.sort()).toEqual(['daily', 'untouched']);
    bus.emit({ e: 'feat_unlocked', id: 'cannon3' });
    bus.emit({ e: 'feat_unlocked', id: 'cannon3' });
    expect(a.unlocked.filter((i) => i === 'cannon3')).toHaveLength(1);
  });

  it('feats that arrive through the slice (profile import, cloud file) are sent', () => {
    const { bus, profile } = setup();
    const a = recorder();
    installAchievements(bus, profile, a);
    expect(a.unlocked).toEqual([]);
    featsSlice(profile).update((d) => { d.unlocked.alltypes = 5; });
    expect(a.unlocked).toEqual(['alltypes']);
  });

  it('does nothing where the portal has no achievements', () => {
    const { bus, profile } = setup();
    featsSlice(profile).update((d) => { d.unlocked.untouched = 1; });
    const a = recorder(false);
    installAchievements(bus, profile, a);
    bus.emit({ e: 'feat_unlocked', id: 'daily' });
    expect(a.unlocked).toEqual([]);
  });
});
