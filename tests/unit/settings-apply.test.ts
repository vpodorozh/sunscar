import { describe, expect, it } from 'vitest';
import { applySettings, REDUCED_FLASH_SCALE, type ApplyTargets } from '../../src/app/features/settings';
import { defaultSettings } from '../../src/app/settings';
import { Trauma } from '../../src/fx/shake';

function fakes() {
  const calls = { flash: [] as number[], volumes: [] as unknown[] };
  const targets: ApplyTargets = {
    trauma: { scale: 1 },
    hitstop: { enabled: true },
    juice: { numbers: { enabled: true }, setFlashScale: (k) => { calls.flash.push(k); } },
    audio: { setVolumes: (v) => { calls.volumes.push(v); } },
  };
  return { targets, calls };
}

describe('applySettings', () => {
  it('maps each setting to its consumer', () => {
    const { targets, calls } = fakes();
    applySettings(targets, { ...defaultSettings(), master: 0.5, music: 0.25, sfx: 0, shake: 0.4, flash: 'reduced', hitstop: false, damageNumbers: false }, false);
    expect(targets.trauma.scale).toBe(0.4);
    expect(targets.hitstop.enabled).toBe(false);
    expect(targets.juice.numbers.enabled).toBe(false);
    expect(calls.flash).toEqual([REDUCED_FLASH_SCALE]);
    expect(calls.volumes).toEqual([{ master: 0.5, music: 0.25, sfx: 0 }]);
  });

  it('full flash is scale 1', () => {
    const { targets, calls } = fakes();
    applySettings(targets, defaultSettings(), false);
    expect(calls.flash).toEqual([1]);
    expect(targets.hitstop.enabled).toBe(true);
  });

  it('nofx keeps shake and hit-stop off', () => {
    const { targets } = fakes();
    applySettings(targets, defaultSettings(), true);
    expect(targets.trauma.scale).toBe(0);
    expect(targets.hitstop.enabled).toBe(false);
  });

  it('shake 0% produces zero camera offset', () => {
    const { targets } = fakes();
    const trauma = new Trauma();
    applySettings({ ...targets, trauma }, { ...defaultSettings(), shake: 0 }, false);
    trauma.add(1);
    const o = trauma.sample(1.23);
    expect(Object.values(o)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});
