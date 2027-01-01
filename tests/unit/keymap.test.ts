import { describe, expect, it } from 'vitest';
import { keyAction } from '../../src/app/input';

describe('keyAction', () => {
  it('uses the physical key: AZERTY KeyW labelled z pans forward, not branch A', () => {
    expect(keyAction('KeyW', 'z')).toBe('forward');
    expect(keyAction('KeyA', 'q')).toBe('left');
    expect(keyAction('KeyQ', 'a')).toBe('orbital');
    expect(keyAction('KeyZ', 'w')).toBe('branchA');
  });

  it('maps digits from the top row and the numpad', () => {
    for (let i = 1; i <= 8; i++) { // 7 / 8: phase-3 Rail Driver / Mine Layer hotkeys (P3-0)
      expect(keyAction(`Digit${i}`, '&')).toBe(`build${i}`);
      expect(keyAction(`Numpad${i}`, String(i))).toBe(`build${i}`);
    }
    expect(keyAction('Digit9', '9')).toBeNull();
  });

  it('falls back to key for digits only when code is empty', () => {
    expect(keyAction('', '3')).toBe('build3');
    expect(keyAction('', 'w')).toBeNull();
    expect(keyAction('KeyJ', '1')).toBeNull();
  });

  it('keeps pause on P with Escape as cancel, plus the rest of the table', () => {
    expect(keyAction('KeyP', 'p')).toBe('pause');
    expect(keyAction('Escape', 'Escape')).toBe('cancel');
    expect(keyAction('Space', ' ')).toBe('next');
    expect(keyAction('ArrowUp', 'ArrowUp')).toBe('forward');
    expect(keyAction('Home', 'Home')).toBe('home');
    expect(keyAction('constructor', '')).toBeNull();
  });
});
