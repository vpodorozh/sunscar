import { describe, expect, it } from 'vitest';
import { portal } from '../../src/app/portal';

describe("portal 'none' adapter (P4-0)", () => {
  it('has every capability and does nothing', async () => {
    expect(portal.name).toBe('none');
    expect(portal.capabilities).toEqual({ share: true, installHint: true, externalLinks: true, achievements: false, quit: false, display: false });
    await expect(portal.init()).resolves.toBeUndefined();
    let called = false;
    portal.onHostMute(() => { called = true; });
    portal.onHostPause(() => { called = true; });
    portal.gameplayStart();
    portal.gameplayStop();
    portal.happyMoment();
    portal.muteChanged(true);
    portal.openLink('https://example.invalid/');
    portal.unlockAchievement('untouched');
    portal.quit();
    expect(called).toBe(false);
  });
});
