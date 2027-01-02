import { afterEach, describe, expect, it } from 'vitest';
import { keyAction } from '../../src/app/input';
import { applyKeys, isReserved, keyLabel, rebind, sanitizeKeys } from '../../src/app/keys';
import { glyphDef } from '../../src/ui/glyphs';

describe('key bindings', () => {
  afterEach(() => applyKeys({}));

  it('a free key moves the action; glyphs follow', () => {
    const r = rebind({}, 'orbital', 'KeyI');
    expect(r).toEqual({ keys: { orbital: 'KeyI' }, moved: null });
    applyKeys(r.keys);
    expect(keyAction('KeyI', 'i')).toBe('orbital');
    expect(keyAction('KeyQ', 'q')).toBeNull();
    expect(glyphDef('orbital').key).toBe('I');
  });

  it('a used key is swapped, so nothing is left unbound', () => {
    const r = rebind({}, 'sell', 'KeyU');
    expect(r).toEqual({ keys: { sell: 'KeyU', upgrade: 'KeyX' }, moved: 'upgrade' });
    expect(rebind(r.keys, 'sell', 'KeyX')).toEqual({ keys: {}, moved: 'upgrade' });
  });

  it('a binding beats the fixed arrow alias; Escape stays cancel', () => {
    applyKeys({ orbital: 'ArrowUp' });
    expect(keyAction('ArrowUp', 'ArrowUp')).toBe('orbital');
    expect(keyAction('ArrowDown', 'ArrowDown')).toBe('back');
    expect(keyAction('Escape', 'Escape')).toBe('cancel');
    expect(isReserved('Escape')).toBe(true);
    expect(isReserved('ShiftLeft')).toBe(true);
    expect(isReserved('KeyF')).toBe(false);
  });

  it('stored keys are sanitized', () => {
    expect(sanitizeKeys({ sell: 'Escape', upgrade: '<b>', nope: 'KeyI' })).toEqual({});
    expect(sanitizeKeys({ sell: 'KeyU' })).toEqual({}); // duplicate of upgrade
    expect(sanitizeKeys({ sell: 'KeyI' })).toEqual({ sell: 'KeyI' });
    expect(keyLabel('Numpad3')).toBe('NUM3');
  });

  it('the hidden T target shortcut follows a rebind and survives a swap (never left unbound)', () => {
    applyKeys(rebind({}, 'target', 'KeyY').keys);
    expect(keyAction('KeyY', 'y')).toBe('target');
    expect(keyAction('KeyT', 't')).toBeNull();
    const r = rebind({}, 'orbital', 'KeyT');
    expect(r.moved).toBe('target');
    applyKeys(r.keys);
    expect(keyAction('KeyT', 't')).toBe('orbital');
    expect(keyAction('KeyQ', 'q')).toBe('target');
  });
});
