import { describe, expect, it } from 'vitest';
import { detectDevice, type DeviceEnv } from '../../src/app/device';

const env: DeviceEnv = { coarse: true, maxTouchPoints: 10, deviceMemory: 4, hardwareConcurrency: 4, deck: true };

describe('Steam Deck preset', () => {
  it('is the desktop tier and layout despite the touchscreen', () => {
    expect(detectDevice(env, { quality: null, touch: false })).toEqual({ touch: false, tier: 'desktop', deck: true });
  });
  it('still honours overrides', () => {
    expect(detectDevice(env, { quality: 'mobile-low', touch: true })).toEqual({ touch: true, tier: 'mobile-low', deck: true });
  });
  it('is off by default', () => {
    expect(detectDevice({ ...env, deck: false }, { quality: null, touch: false }).deck).toBeUndefined();
  });
});
