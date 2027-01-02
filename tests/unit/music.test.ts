// Adaptive soundtrack (RELEASE_REVIEW_1 S1): themes, sequencer / scheduler logic and the Music class on a fake AudioContext.
import { describe, expect, it } from 'vitest';
import type { Engine } from '../../src/audio/engine';
import { Music, type MusicState } from '../../src/audio/music';
import {
  chordAt, composeStep, densityCut, layerTargets, Pressure, StepClock, VoicePool, type StepCtl,
} from '../../src/audio/music/sequencer';
import { THEME_SRC, THEMES, themeFor, type ThemeId } from '../../src/audio/music/themes';
import { degree, MODES, triad, voiceInto } from '../../src/audio/music/theory';
import { MAP_IDS } from '../../src/sim/ids';

// ---------------------------------------------------------------------------------------------- fake WebAudio

class FakeParam {
  events: [string, number, number][] = [];
  constructor(public value: number) {}
  setValueAtTime(v: number, t: number): this { this.events.push(['set', v, t]); this.value = v; return this; }
  linearRampToValueAtTime(v: number, t: number): this { this.events.push(['lin', v, t]); this.value = v; return this; }
  exponentialRampToValueAtTime(v: number, t: number): this {
    if (v <= 0) throw new RangeError('exponential ramp to <= 0');
    this.events.push(['exp', v, t]); this.value = v; return this;
  }
  setTargetAtTime(v: number, t: number): this { this.events.push(['target', v, t]); this.value = v; return this; }
  cancelScheduledValues(): this { return this; }
}

class FakeNode {
  outs: unknown[] = [];
  disconnected = false;
  constructor(readonly ctx: FakeCtx) { ctx.nodes++; }
  connect<T>(d: T): T { this.outs.push(d); return d; }
  disconnect(): void { this.outs = []; this.disconnected = true; }
}
class FakeGain extends FakeNode { gain = new FakeParam(1); }
class FakeFilter extends FakeNode { type = 'lowpass'; frequency = new FakeParam(350); Q = new FakeParam(1); }
class FakeComp extends FakeNode {
  threshold = new FakeParam(-24); knee = new FakeParam(30); ratio = new FakeParam(12);
  attack = new FakeParam(0.003); release = new FakeParam(0.25); reduction = 0;
}
class FakeSource extends FakeNode {
  onended: (() => void) | null = null;
  startT = -1; stopT = -1;
  start(t = 0): void {
    if (this.startT >= 0) throw new Error('started twice');
    this.startT = t; this.ctx.sources.push(this); this.ctx.all.push(this);
  }
  stop(t = 0): void { this.stopT = t; }
}
class FakeOsc extends FakeSource { type = 'sine'; frequency = new FakeParam(440); detune = new FakeParam(0); }
class FakeBufSrc extends FakeSource { buffer: unknown = null; loop = false; playbackRate = new FakeParam(1); }

class FakeCtx {
  currentTime = 0;
  sampleRate = 44100;
  nodes = 0;
  sources: FakeSource[] = [];
  /** every source ever started */
  all: FakeSource[] = [];
  createGain(): FakeGain { return new FakeGain(this); }
  createBiquadFilter(): FakeFilter { return new FakeFilter(this); }
  comps: FakeComp[] = [];
  createDynamicsCompressor(): FakeComp { const c = new FakeComp(this); this.comps.push(c); return c; }
  createOscillator(): FakeOsc { return new FakeOsc(this); }
  createBufferSource(): FakeBufSrc { return new FakeBufSrc(this); }
  /** advance the clock and fire `ended` for every source that has stopped */
  advance(dt: number): void {
    this.currentTime += dt;
    for (const s of this.sources) {
      if (s.stopT >= 0 && s.stopT <= this.currentTime && s.onended) { const f = s.onended; s.onended = null; f(); }
    }
    this.sources = this.sources.filter((s) => s.stopT < 0 || s.stopT > this.currentTime);
  }
}

function fakeEngine(): { eng: Engine; ctx: FakeCtx; bus: FakeGain } {
  const ctx = new FakeCtx();
  const bus = ctx.createGain();
  const buf = { duration: 2 };
  const eng = { ctx, buses: { music: bus }, white: buf, brown: buf, voice: () => null } as unknown as Engine;
  return { eng, ctx, bus };
}

function gameState(over: { phase?: MusicState['phase']; map?: string; enemies?: number; boss?: string } = {}): MusicState {
  const n = over.enemies ?? 0;
  const enemies = Array.from({ length: n }, () => ({ type: 'raider', hp: 10 }));
  if (over.boss) enemies.push({ type: over.boss, hp: 100 });
  return {
    phase: over.phase ?? 'playing', wave: 5, spawners: [],
    enemies: enemies as unknown as MusicState['enemies'],
    config: { map: (over.map ?? 'scar') as MusicState['config']['map'] },
    mods: { finalWave: 20 },
  };
}

function run(m: Music, ctx: FakeCtx, st: MusicState, seconds: number, dt = 1 / 60): void {
  for (let t = 0; t < seconds; t += dt) { m.update(dt, st); ctx.advance(dt); }
}

// ---------------------------------------------------------------------------------------------- themes

describe('themes', () => {
  const ids = Object.keys(THEMES) as ThemeId[];

  it('covers every map id plus the menu', () => {
    for (const id of MAP_IDS) expect(THEMES[id], id).toBeDefined();
    expect(THEMES.menu).toBeDefined();
  });

  it('pattern rows are one bar and motifs two bars long', () => {
    for (const id of ids) {
      const s = THEME_SRC[id];
      for (const row of [s.kick, s.low, s.high, s.bass, s.arp]) expect(row.length, `${id} ${row}`).toBe(s.steps);
      expect(s.motif.length, id).toBe(s.steps * 2);
      if (s.motifB) expect(s.motifB.length, id).toBe(s.steps * 2);
    }
  });

  it('each map has its own root + mode, tempo/meter pair and motif', () => {
    const keys = new Set<string>();
    const motifs = new Set<string>();
    for (const id of MAP_IDS) {
      const s = THEME_SRC[id];
      keys.add(`${s.root % 12}:${s.mode}`);
      motifs.add(s.motif);
    }
    expect(keys.size).toBe(MAP_IDS.length);
    expect(motifs.size).toBe(MAP_IDS.length);
    expect(new Set(ids.map((id) => `${THEMES[id].bpm}/${THEMES[id].steps}`)).size).toBe(ids.length);
  });

  it('harmony moves: at least four chords, no chord held 20 s or more', () => {
    for (const id of ids) {
      const th = THEMES[id];
      expect(th.prog.length, id).toBeGreaterThanOrEqual(4);
      expect(new Set(th.prog).size, id).toBeGreaterThanOrEqual(3);
      expect(th.barDur * th.barsPerChord, id).toBeLessThan(20);
    }
  });

  it('generated maps vary arp and motif by seed; unknown maps fall back to The Scar', () => {
    const a = themeFor('gen', 0), b = themeFor('gen', 0x1234567);
    expect(a.arp.join()).not.toBe(b.arp.join());
    expect(themeFor('nope').id).toBe('scar');
    expect(themeFor(undefined).id).toBe('scar');
  });
});

describe('theory', () => {
  it('degrees wrap by octaves and triads stack thirds', () => {
    expect(degree(MODES.aeolian, 57, 0)).toBe(57);
    expect(degree(MODES.aeolian, 57, 7)).toBe(69);
    expect(degree(MODES.aeolian, 57, -1)).toBe(55);
    expect(triad(MODES.hijaz, 50, 0)).toEqual([50, 54, 57]); // D major in D hijaz
    expect(voiceInto([60, 64, 79], 55)).toEqual([55, 60, 64]);
  });
});

// ---------------------------------------------------------------------------------------------- sequencer

describe('StepClock (lookahead scheduler)', () => {
  it('emits each step once, only inside the lookahead window, in order', () => {
    const c = new StepClock(0.125, 16, 0.1);
    const seen: number[] = [];
    let now = 0;
    for (let f = 0; f < 240; f++) { // 4 s at 60 fps
      c.run(now, now + 0.2, (_b, _s, t) => { expect(t).toBeLessThan(now + 0.2); expect(t).toBeGreaterThanOrEqual(now - 0.05); seen.push(t); });
      now += 1 / 60;
    }
    for (let i = 1; i < seen.length; i++) expect(seen[i] - seen[i - 1]).toBeCloseTo(0.125, 9);
    expect(seen.length).toBe(Math.floor((4 + 0.2 - 0.1) / 0.125) + 1);
  });

  it('after a stall it skips ahead on the grid instead of bursting', () => {
    const c = new StepClock(0.125, 16, 0);
    c.run(0, 0.2, () => undefined); // steps 0, 1
    const out: [number, number, number][] = [];
    const n = c.run(10, 10.2, (b, s, t) => out.push([b, s, t]));
    expect(n).toBeLessThanOrEqual(2);
    for (const [b, s, t] of out) {
      expect(t).toBeGreaterThanOrEqual(10 - 0.05);
      expect(b * 16 + s).toBe(Math.round(t / 0.125)); // phase kept: step index matches the grid
    }
  });

  it('nextBar is the next step 0', () => {
    const c = new StepClock(0.1, 14, 0);
    c.run(0, 0.35, () => undefined); // 4 steps
    expect(c.nextBar()).toBeCloseTo(1.4, 9);
  });
});

describe('composeStep', () => {
  const ctl = (mode: StepCtl['mode'], intensity: number, boss: StepCtl['boss'] = null): StepCtl =>
    ({ mode, intensity, boss, mix: layerTargets(mode, intensity) });
  const bar = (th = THEMES.scar, c: StepCtl, b = 0) => Array.from({ length: th.steps }, (_, s) => composeStep(th, b, s, c)).flat();

  it('is deterministic', () => {
    expect(bar(THEMES.wadi, ctl('combat', 0.6), 3)).toEqual(bar(THEMES.wadi, ctl('combat', 0.6), 3));
  });

  it('pad only at chord changes, following the progression', () => {
    const th = THEMES.scar;
    const pads = [0, 1, 2, 3].map((b) => bar(th, ctl('combat', 0.5), b).filter((e) => e.inst === 'pad'));
    expect(pads.map((p) => p.length)).toEqual([1, 0, 1, 0]);
    expect(chordAt(th, 0)).not.toBe(chordAt(th, 2));
    expect(pads[0][0].notes).not.toEqual(pads[2][0].notes);
  });

  it('density rises with pressure; calm is sparse; menu has no kick', () => {
    const th = THEMES.scar;
    const drums = (c: StepCtl) => bar(th, c).filter((e) => e.inst === 'kick' || e.inst === 'low' || e.inst === 'high').length;
    expect(drums(ctl('combat', 0.9))).toBeGreaterThan(drums(ctl('combat', 0.1)));
    expect(drums(ctl('calm', 0))).toBeLessThan(drums(ctl('combat', 0.5)));
    expect(bar(THEMES.menu, ctl('menu', 0)).some((e) => e.inst === 'kick')).toBe(false);
    expect(densityCut('combat', 1)).toBe(0);
  });

  it('boss layer: colossus march and brass, leviathan sub and tritone', () => {
    const col = bar(THEMES.scar, ctl('boss', 0.2, 'colossus'));
    expect(col.some((e) => e.inst === 'bossTom')).toBe(true);
    const brass = col.filter((e) => e.inst === 'bossBrass').map((e) => e.notes[0] - THEMES.scar.root - 12);
    expect(brass).toEqual([0, 1]);
    const lev = bar(THEMES.twinmaw, ctl('boss', 0.2, 'leviathan'));
    expect(lev.some((e) => e.inst === 'bossSub')).toBe(true);
    expect(lev.filter((e) => e.inst === 'bossBrass').map((e) => e.notes[0] - THEMES.twinmaw.root - 12)).toEqual([0, 6]);
    expect(bar(THEMES.scar, ctl('combat', 0.9)).some((e) => e.layer === 'boss')).toBe(false);
  });

  it('every theme has a lead line and an arp line', () => {
    for (const th of Object.values(THEMES)) {
      const evs = [0, 1].flatMap((b) => bar(th, ctl('combat', 1), b));
      expect(evs.some((e) => e.inst === 'lead'), th.id).toBe(true);
      expect(evs.some((e) => e.inst === 'arp'), th.id).toBe(true);
      for (const e of evs) for (const m of e.notes) expect(Number.isFinite(m)).toBe(true);
    }
  });
});

describe('layer mix, voice pool, pressure', () => {
  it('layers rise with intensity; boss adds the boss layer', () => {
    const lo = layerTargets('combat', 0.1), hi = layerTargets('combat', 0.9);
    for (const l of ['bass', 'kick', 'low', 'high', 'arp', 'lead'] as const) expect(hi[l]).toBeGreaterThanOrEqual(lo[l]);
    expect(layerTargets('boss', 0).boss).toBe(1);
    expect(layerTargets('combat', 1).boss).toBe(0);
    expect(layerTargets('end', 1).kick).toBe(0);
  });

  it('voice pool caps voices and drops decoration first', () => {
    const p = new VoicePool(8);
    let ok1 = 0;
    for (let i = 0; i < 10; i++) if (p.acquire(0, 1, 1)) ok1++;
    expect(ok1).toBe(6); // 25% reserved above decoration
    expect(p.acquire(0, 1, 3)).toBe(true);
    expect(p.acquire(0, 1, 3)).toBe(true);
    expect(p.acquire(0, 1, 3)).toBe(false);
    expect(p.acquire(1.5, 2, 1)).toBe(true); // earlier voices ended
    expect(p.active(1.6)).toBe(1);
  });

  it('pressure rises fast, falls slowly, and leaks push it up', () => {
    const a = new Pressure();
    for (let i = 0; i < 60; i++) a.update(0.05, { enemies: 50, progress: 0.5, active: true });
    const peak = a.value;
    expect(peak).toBeGreaterThan(0.6);
    for (let i = 0; i < 20; i++) a.update(0.05, { enemies: 0, progress: 0.5, active: true });
    expect(a.value).toBeGreaterThan(peak * 0.6);
    const b = new Pressure(), c = new Pressure();
    c.leak(3);
    for (let i = 0; i < 40; i++) { b.update(0.05, { enemies: 5, progress: 0, active: true }); c.update(0.05, { enemies: 5, progress: 0, active: true }); }
    expect(c.value).toBeGreaterThan(b.value);
  });
});

// ---------------------------------------------------------------------------------------------- Music on a fake context

describe('Music (fake AudioContext)', () => {
  it('plays the menu theme on the menu and the map theme in a run, crossfading between them', () => {
    const { eng, ctx } = fakeEngine();
    const m = new Music(eng);
    run(m, ctx, gameState({ phase: 'menu' }), 2);
    expect(m.snapshot()).toMatchObject({ theme: 'menu', mode: 'menu', decks: 1 });
    run(m, ctx, gameState({ map: 'nightbloom' }), 0.5);
    expect(m.snapshot()).toMatchObject({ theme: 'nightbloom', mode: 'calm', decks: 2 });
    run(m, ctx, gameState({ map: 'nightbloom' }), 8);
    expect(m.snapshot().decks).toBe(1);
  });

  it('ducks to the calm layers on the pause screen, holds the pressure, and returns to the menu theme on MENU', () => {
    const { eng, ctx } = fakeEngine();
    const m = new Music(eng);
    const st = gameState({ map: 'mirage', enemies: 40 });
    run(m, ctx, st, 6);
    const before = m.snapshot();
    expect(before).toMatchObject({ mode: 'combat', paused: false });
    for (let t = 0; t < 4; t += 1 / 60) { m.update(1 / 60, st, true); ctx.advance(1 / 60); }
    expect(m.snapshot()).toMatchObject({ mode: 'calm', paused: true, theme: 'mirage' });
    expect(m.snapshot().intensity).toBeCloseTo(before.intensity, 5);
    run(m, ctx, st, 0.5);
    expect(m.snapshot()).toMatchObject({ mode: 'combat', paused: false });
    run(m, ctx, gameState({ phase: 'menu' }), 0.5);
    expect(m.snapshot()).toMatchObject({ mode: 'menu', theme: 'menu' });
    // a pause flag on the menu (no run) changes nothing
    for (let t = 0; t < 1; t += 1 / 60) { m.update(1 / 60, gameState({ phase: 'menu' }), true); ctx.advance(1 / 60); }
    expect(m.snapshot()).toMatchObject({ mode: 'menu', paused: false });
  });

  it('schedules only inside the lookahead and never in the past', () => {
    const { eng, ctx } = fakeEngine();
    const m = new Music(eng);
    const st = gameState({ map: 'twinmaw', enemies: 40 });
    for (let i = 0; i < 600; i++) {
      const before = ctx.sources.length;
      m.update(1 / 60, st);
      for (const s of ctx.sources.slice(before)) {
        expect(s.startT).toBeGreaterThanOrEqual(ctx.currentTime - 1e-9);
        expect(s.startT).toBeLessThan(ctx.currentTime + 0.25 + 0.2); // lookahead + swing / strum offsets
      }
      ctx.advance(1 / 60);
    }
  });

  it('keeps voices bounded and cleans up nodes in a long boss fight', () => {
    const { eng, ctx } = fakeEngine();
    const m = new Music(eng);
    const st = gameState({ map: 'wadi', enemies: 80, boss: 'leviathan' });
    run(m, ctx, st, 30);
    const s = m.snapshot();
    expect(s.mode).toBe('boss');
    expect(s.boss).toBe('leviathan');
    expect(s.voices).toBeLessThanOrEqual(32);
    expect(s.intensity).toBeGreaterThan(0.6);
    expect(ctx.sources.length).toBeLessThan(200); // ended sources were released
  });

  it('lite mode uses a smaller voice budget and fewer oscillators', () => {
    const count = (lite: boolean) => {
      const { eng, ctx } = fakeEngine();
      const m = new Music(eng, { lite });
      run(m, ctx, gameState({ map: 'scar', enemies: 60, boss: 'colossus' }), 10);
      return ctx.all.length;
    };
    expect(count(true)).toBeLessThan(count(false));
  });

  it('victory and defeat cues play after the sfx stinger, in end mode', () => {
    for (const won of [true, false]) {
      const { eng, ctx } = fakeEngine();
      const m = new Music(eng);
      run(m, ctx, gameState({ map: 'glasspan', enemies: 10 }), 3);
      m.handle([{ t: 'gameOver', won }]);
      const t0 = ctx.currentTime;
      const before = ctx.all.length;
      run(m, ctx, gameState({ map: 'glasspan', phase: won ? 'won' : 'lost' }), 1.5);
      const mid = ctx.all.filter((s) => s.startT >= t0 + 1.9).length;
      expect(mid).toBe(0);
      run(m, ctx, gameState({ map: 'glasspan', phase: won ? 'won' : 'lost' }), 1.5);
      expect(m.snapshot().mode).toBe('end');
      expect(ctx.all.slice(before).some((s) => s.startT >= t0 + 1.95)).toBe(true);
    }
  });

  it('leak events raise intensity', () => {
    const a = fakeEngine(), b = fakeEngine();
    const ma = new Music(a.eng), mb = new Music(b.eng);
    const st = gameState({ map: 'mirage', enemies: 6 });
    run(ma, a.ctx, st, 1);
    run(mb, b.ctx, st, 1);
    mb.handle([{ t: 'leak', id: 1, type: 'raider', dmg: 1, coreHp: 10 }, { t: 'leak', id: 2, type: 'raider', dmg: 1, coreHp: 9 }]);
    run(ma, a.ctx, st, 2);
    run(mb, b.ctx, st, 2);
    expect(mb.snapshot().intensity).toBeGreaterThan(ma.snapshot().intensity);
  });

  it('routes everything through a limiter into the music bus (slider / mute apply)', () => {
    const { eng, ctx, bus } = fakeEngine();
    const m = new Music(eng);
    run(m, ctx, gameState({ map: 'gen' }), 1);
    expect(ctx.comps.length).toBe(1);
    const lim = ctx.comps[0];
    expect(lim.outs).toEqual([bus]);
    expect(lim.ratio.value).toBeGreaterThanOrEqual(20);
    expect(lim.threshold.value).toBeLessThan(0);
  });
});
