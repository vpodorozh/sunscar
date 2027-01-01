// P2-A Game config layers: persistent per-feature run options that survive RETRY (modes < perks < challenge).
import { describe, expect, it } from 'vitest';
import { createBus } from '../../src/app/bus';
import { CONFIG_LAYERS, Game } from '../../src/app/game';
import { parseParams } from '../../src/app/params';

const game = (q = '?seed=5&test') => new Game(parseParams(q), createBus());

describe('Game config layers', () => {
  it('order is fixed', () => expect(CONFIG_LAYERS).toEqual(['modes', 'perks', 'challenge']));

  it('apply to the menu state at once and to every later run, RETRY included', () => {
    const g = game();
    g.setConfigLayer('modes', { length: 'skirmish', difficulty: 'recruit' });
    expect(g.state.phase).toBe('menu');
    expect(g.state.config).toMatchObject({ seed: 5, length: 'skirmish', difficulty: 'recruit' });
    g.start();
    g.restart();
    expect(g.state.config).toMatchObject({ length: 'skirmish', difficulty: 'recruit' });
    g.newRun();
    expect(g.state.config).toMatchObject({ length: 'skirmish', difficulty: 'recruit' });
  });

  it('later layers win; the one-shot patch wins over layers; null clears', () => {
    const g = game();
    g.setConfigLayer('modes', { difficulty: 'recruit', mutators: ['swarm'] });
    g.setConfigLayer('perks', { perks: ['veins'] });
    g.setConfigLayer('challenge', { difficulty: 'veteran', perks: [] });
    expect(g.state.config).toMatchObject({ difficulty: 'veteran', mutators: ['swarm'], perks: [] });
    g.setNextRunConfig({ difficulty: 'scorched' });
    expect(g.state.config.difficulty).toBe('scorched');
    g.setConfigLayer('challenge', null);
    expect(g.state.config).toMatchObject({ difficulty: 'scorched', perks: ['veins'] }); // one-shot survives the rebuild
    g.start();
    g.restart();
    expect(g.state.config).toMatchObject({ difficulty: 'recruit', perks: ['veins'] }); // …and is gone after its run
    expect(g.configLayer('challenge')).toBeNull();
    expect(g.configLayer('perks')).toEqual({ perks: ['veins'] });
  });

  it('a layer seed pins the seed of every run until cleared', () => {
    const g = game('?test');
    const before = g.state.seed;
    g.setConfigLayer('challenge', { seed: 777, mutators: ['glass'] });
    expect(g.state.seed).toBe(777);
    g.start();
    g.restart();
    expect(g.state.seed).toBe(777);
    g.setConfigLayer('challenge', null);
    g.newRun(undefined, false);
    expect(g.state.seed).not.toBe(777);
    expect(typeof before).toBe('number');
  });

  it('mods follow the merged config', () => {
    const g = game();
    g.setConfigLayer('modes', { length: 'siege', difficulty: 'veteran' });
    expect(g.state.mods.finalWave).toBe(20);
  });

  it('a pending first-run opening survives mode / perk / daily layer changes in the menu, and only applies once', () => {
    const g = game('?test');
    g.setConfigLayer('modes', { length: 'skirmish', difficulty: 'veteran' });
    g.setNextRunConfig({ opening: 'firstRun' });
    g.setConfigLayer('modes', { length: 'siege', difficulty: 'recruit' });
    g.setConfigLayer('perks', { perks: ['veins'] });
    g.setConfigLayer('challenge', { seed: 3 });
    g.setConfigLayer('challenge', null);
    expect(g.state.config).toMatchObject({ opening: 'firstRun', length: 'siege', difficulty: 'recruit' });
    expect(g.state.turrets.length).toBeGreaterThan(0); // opening turrets placed on the menu state
    g.start();
    g.restart();
    expect(g.state.config.opening).toBeUndefined();
  });

  it('newRun(patch) can cancel a pending opening (daily start)', () => {
    const g = game('?test');
    g.setNextRunConfig({ opening: 'firstRun' });
    g.newRun({ opening: undefined });
    expect(g.state.config.opening).toBeUndefined();
    g.restart();
    expect(g.state.config.opening).toBeUndefined();
  });
});
