// P2-B medals: cell key, eligibility, flawless vs win, upgrade-only; feature wiring on the app bus.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { improvedMedal, medalEligible, medalRank, medalsSlice, runMedal } from '../../src/app/slices/medals';
import { createBus, type AppEvent } from '../../src/app/bus';
import { createProfile } from '../../src/app/profile';
import { resetStorageForTests } from '../../src/app/storage';
import medalsFeature from '../../src/app/features/medals';
import type { AppContext } from '../../src/app/features';
import { createGame } from '../../src/sim/state';
import { MemoryStorage, installStorage, removeStorage } from './fakeStorage';
import type { GameConfig } from '../../src/sim/types';

const base: GameConfig = { seed: 1 };

describe('medal rules', () => {
  it('a won default run earns scar:siege:veteran; flawless when no leaks', () => {
    expect(runMedal(base, true, 0)).toEqual({ cell: 'scar:siege:veteran', medal: 'flawless' });
    expect(runMedal(base, true, 3)).toEqual({ cell: 'scar:siege:veteran', medal: 'win' });
    expect(runMedal({ seed: 2, map: 'scar', length: 'skirmish', difficulty: 'recruit' }, true, 1))
      .toEqual({ cell: 'scar:skirmish:recruit', medal: 'win' });
  });
  it('lost runs earn nothing', () => {
    expect(runMedal(base, false, 0)).toBeNull();
  });
  it('exclusions: mutators, god, debug start, daily', () => {
    const bad: GameConfig[] = [
      { ...base, mutators: ['swarm'] }, { ...base, god: true }, { ...base, startWave: 5 }, { ...base, startMoney: 999 }, { ...base, daily: 3 },
    ];
    for (const c of bad) {
      expect(medalEligible(c)).toBe(false);
      expect(runMedal(c, true, 0)).toBeNull();
    }
    expect(medalEligible({ ...base, mutators: [] })).toBe(true);
    expect(medalEligible({ ...base, perks: ['veins'] })).toBe(true);
  });
  it('upgrade only: none → win → flawless, never down', () => {
    expect(medalRank(undefined)).toBe(0);
    expect(medalRank('junk')).toBe(0);
    expect(improvedMedal(undefined, 'win')).toBe('win');
    expect(improvedMedal('win', 'flawless')).toBe('flawless');
    expect(improvedMedal('win', 'win')).toBeNull();
    expect(improvedMedal('flawless', 'win')).toBeNull();
    expect(improvedMedal('flawless', 'flawless')).toBeNull();
    expect(improvedMedal('garbage', 'win')).toBe('win');
  });
});

// ---- feature wiring (features/medals.ts) with a minimal fake DOM ----
class FakeEl {
  children: FakeEl[] = [];
  parent: FakeEl | null = null;
  attrs: Record<string, string> = {};
  dataset: Record<string, string> = {};
  className = '';
  textContent = '';
  innerHTML = '';
  private cls = new Set<string>();
  classList = { toggle: (c: string, on?: boolean) => { (on ?? !this.cls.has(c)) ? this.cls.add(c) : this.cls.delete(c); }, add: (c: string) => this.cls.add(c), remove: (c: string) => this.cls.delete(c) };
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  append(...n: FakeEl[]) { for (const c of n) { c.remove(); c.parent = this; this.children.push(c); } }
  prepend(...n: FakeEl[]) { for (const c of n.reverse()) { c.remove(); c.parent = this; this.children.unshift(c); } }
  remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } }
  get firstElementChild() { return this.children[0] ?? null; }
}

describe('medals feature', () => {
  beforeEach(() => {
    installStorage(new MemoryStorage());
    resetStorageForTests();
    vi.useFakeTimers();
    vi.stubGlobal('document', { createElement: () => new FakeEl() });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    removeStorage();
  });

  it('awards, upgrades only, emits medal_awarded only on improvement, stamps the rewards slot', () => {
    const bus = createBus();
    const profile = createProfile({ bus });
    const rewards = new FakeEl();
    const ctx = {
      bus, profile, params: { autoplay: false }, settings: { get: () => ({ flash: 'reduced' }) },
      screens: { over: { slot: () => rewards } },
    } as unknown as AppContext;
    medalsFeature.init(ctx);
    const awarded: AppEvent[] = [];
    bus.on('medal_awarded', (e) => awarded.push(e));
    const end = (won: boolean, leaks: number, over: Partial<Parameters<typeof createGame>[0]> = {}) => {
      const s = createGame({ seed: 1, length: 'skirmish', difficulty: 'recruit', ...over });
      s.stats.leaks = leaks;
      bus.emit({ e: 'run_start', config: s.config, resumed: false });
      bus.emit({ e: 'run_end', won, state: s });
    };
    end(true, 2);
    expect(medalsSlice(profile).get().cells['scar:skirmish:recruit']).toBe('win');
    expect(awarded).toEqual([{ e: 'medal_awarded', cell: 'scar:skirmish:recruit', medal: 'win' }]);
    expect(rewards.children.length).toBe(1);
    end(true, 5); // same medal again: nothing
    expect(awarded.length).toBe(1);
    expect(rewards.children.length).toBe(0);
    end(false, 0);
    end(true, 0, { mutators: ['swarm'] });
    expect(awarded.length).toBe(1);
    end(true, 0);
    expect(medalsSlice(profile).get().cells['scar:skirmish:recruit']).toBe('flawless');
    expect(awarded.at(-1)).toEqual({ e: 'medal_awarded', cell: 'scar:skirmish:recruit', medal: 'flawless' });
    end(true, 3); // never downgrades
    expect(medalsSlice(profile).get().cells['scar:skirmish:recruit']).toBe('flawless');
    expect(awarded.length).toBe(2);
  });
});
