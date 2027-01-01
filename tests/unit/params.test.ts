import { describe, expect, it } from 'vitest';
import { parseParams } from '../../src/app/params';

describe('parseParams', () => {
  it('defaults', () => {
    const p = parseParams('', () => 42);
    expect(p).toMatchObject({ seed: 42, seedGiven: false, autostart: false, speed: 1, wave: null, money: null, god: false, mute: false, nofx: false, autoplay: false, debug: false });
  });
  it('flags and values, with clamping', () => {
    const p = parseParams('?seed=7&autostart&speed=99&wave=0&money=500&god&mute&nofx&autoplay&debug', () => 1);
    expect(p).toMatchObject({ seed: 7, seedGiven: true, autostart: true, speed: 16, wave: 1, money: 500, god: true, mute: true, nofx: true, autoplay: true, debug: true });
    expect(parseParams('?wave=150').wave).toBe(99);
    expect(parseParams('?speed=0').speed).toBe(1);
  });
  it('garbage falls back to defaults', () => {
    const p = parseParams('?seed=abc&speed=fast&wave=x&money=-5', () => 3);
    expect(p).toMatchObject({ seed: 3, seedGiven: false, speed: 1, wave: null, money: null });
  });
  it('stats flag', () => {
    expect(parseParams('', () => 1).stats).toBe(false);
    expect(parseParams('?stats', () => 1).stats).toBe(true);
  });
  it('test flag', () => {
    expect(parseParams('', () => 1).test).toBe(false);
    expect(parseParams('?test', () => 1).test).toBe(true);
    expect(parseParams('?test=0', () => 1).test).toBe(false);
  });
});

describe('phase-2 params (P2-A: parse only)', () => {
  it('defaults are null / empty', () => {
    expect(parseParams('', () => 1)).toMatchObject({ map: null, length: null, difficulty: null, mutators: [], daily: null, code: null });
  });
  it('valid values, case-insensitive; mutators de-duplicated in MUTATOR_IDS order, unknown dropped', () => {
    const p = parseParams('?map=SCAR&len=skirmish&diff=Scorched&mut=glass,swarm,nope,glass&daily=2028-02-29&c=AbC-_123', () => 1);
    expect(p).toMatchObject({ map: 'scar', length: 'skirmish', difficulty: 'scorched', mutators: ['swarm', 'glass'], daily: '2028-02-29', code: 'AbC-_123' });
  });
  it('garbage → null', () => {
    const p = parseParams('?map=moon&len=long&diff=easy&mut=&daily=2027-02-29&c=%%%', () => 1);
    expect(p).toMatchObject({ map: null, length: null, difficulty: null, mutators: [], daily: null, code: null });
    expect(parseParams('?daily=2027-13-01').daily).toBeNull();
    expect(parseParams('?daily=27-01-01').daily).toBeNull();
    expect(parseParams('?daily=2100-02-29').daily).toBeNull();
    expect(parseParams('?daily=2000-02-29').daily).toBe('2000-02-29');
  });
});
