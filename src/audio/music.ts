// Adaptive synthesised soundtrack (RELEASE_REVIEW_1 S1, DESIGN §11).
// One theme per map plus the menu (music/themes.ts), sequenced with a lookahead scheduler on the audio clock
// (music/sequencer.ts). Layers (pad, bass, drums, arp, lead, boss) fade with the mode (menu / calm build phase /
// combat / boss / end) and with wave pressure (enemy count, recent leaks, run progress). Theme changes crossfade on a
// bar line. Victory / defeat cues follow the sfx stinger in the map's key. Everything runs into a limiter before the
// music bus, so the MUSIC slider and mute (master) apply and the layers can never clip.
import type { GameEvent } from '../sim/events';
import type { GameState } from '../sim/types';
import type { Engine } from './engine';
import { playNote, type InstRes } from './music/instruments';
import {
  type BossKind, composeStep, LAYERS, type Layer, type LayerMix, layerTargets, levelDb, type MusicMode,
  type NoteEvent, Pressure, priorityOf, StepClock, VoicePool,
} from './music/sequencer';
import { degree, rng, triad } from './music/theory';
import { type Theme, themeFor, THEMES } from './music/themes';

const LOOKAHEAD = 0.25; // seconds scheduled ahead of the audio clock
const XFADE = 2.5; // theme crossfade length
const CUE_DELAY = 2.0; // victory / defeat cue starts after the sfx stinger
const LAYER_TC = 0.6; // layer fade time constant
const INPUT_GAIN = 0.85;
const PAUSE_GAIN = 0.45; // the pause screen ducks the soundtrack and drops it to the calm layers

const dbGain = (db: number): number => 10 ** (db / 20);

/** The slice of GameState the music reads. */
export type MusicState = Pick<GameState, 'phase' | 'enemies' | 'spawners' | 'wave'> & {
  config: Pick<GameState['config'], 'map' | 'mapSeed'>;
  mods: Pick<GameState['mods'], 'finalWave'>;
};

interface Deck {
  theme: Theme;
  key: string;
  clock: StepClock;
  out: GainNode;
  tone: BiquadFilterNode;
  /** theme loudness trim and combat lift */
  level: GainNode;
  layers: Record<Layer, GainNode>;
  /** no notes start at or after this time (fading out) */
  stopAt: number;
  /** disconnect after this time */
  dieAt: number;
}

export interface MusicSnapshot {
  theme: string; mode: MusicMode; paused: boolean; intensity: number; /** limiter gain reduction, dB (<= 0) */ limiter: number; boss: BossKind; decks: number; voices: number; dropped: number;
}

export class Music {
  readonly lite: boolean;
  private readonly input: GainNode;
  private readonly lim: DynamicsCompressorNode;
  private readonly cueBus: GainNode;
  private decks: Deck[] = [];
  /** decks cut by a rapid third switch, disconnected after a short fade */
  private dying: Deck[] = [];
  private readonly pressure = new Pressure();
  private readonly pool: VoicePool;
  private readonly res: InstRes;
  private mode: MusicMode = 'menu';
  private boss: BossKind = null;
  private intensity = 0;
  private mix: LayerMix = layerTargets('menu', 0);
  private applied: LayerMix | null = null;
  private cue: { won: boolean; at: number } | null = null;
  private paused = false;

  constructor(private readonly e: Engine, opts: { lite?: boolean } = {}) {
    const ctx = e.ctx;
    this.lite = !!opts.lite;
    this.pool = new VoicePool(this.lite ? 18 : 32);
    this.res = { white: e.white, brown: e.brown, lite: this.lite, rnd: rng(0x5c4a) };
    // limiter: fast, high ratio, a little under 0 dBFS; then the user-scaled music bus
    const lim = (this.lim = ctx.createDynamicsCompressor());
    lim.threshold.value = -6;
    lim.knee.value = 2;
    lim.ratio.value = 20;
    lim.attack.value = 0.002;
    lim.release.value = 0.15;
    lim.connect(e.buses.music);
    this.input = ctx.createGain();
    this.input.gain.value = INPUT_GAIN;
    this.input.connect(lim);
    this.cueBus = ctx.createGain();
    this.cueBus.gain.value = 1;
    this.cueBus.connect(this.input);
  }

  /** Sim events: leaks raise pressure; game over queues the victory / defeat cue. */
  handle(events: readonly GameEvent[]): void {
    for (const ev of events) {
      if (ev.t === 'leak') this.pressure.leak();
      else if (ev.t === 'gameOver') this.cue = { won: ev.won, at: this.e.ctx.currentTime + CUE_DELAY };
    }
  }

  /** `paused`: the run is on the pause screen (the sim is frozen): the calm layers only, ducked, pressure held. */
  update(dt: number, state: MusicState, paused = false): void {
    const ctx = this.e.ctx;
    const now = ctx.currentTime;
    const ph = state.phase;
    const active = ph === 'playing' || ph === 'countdown';
    const hold = paused && active;
    if (hold !== this.paused) {
      this.paused = hold;
      this.input.gain.setTargetAtTime(hold ? PAUSE_GAIN : INPUT_GAIN, now, 0.15);
    }

    let boss: BossKind = null;
    if (active) {
      for (const en of state.enemies) {
        if (en.hp <= 0) continue;
        if (en.type === 'colossus') { boss = 'colossus'; break; }
        if (en.type === 'leviathan') boss = 'leviathan';
      }
    }
    this.boss = boss;
    const calm = state.enemies.length === 0 && state.spawners.length === 0;
    this.mode = ph === 'menu' ? 'menu' : ph === 'won' || ph === 'lost' ? 'end' : hold || calm ? 'calm' : boss ? 'boss' : 'combat';
    const fighting = this.mode === 'combat' || this.mode === 'boss';
    if (this.mode === 'menu') this.cue = null;
    if (!hold) {
      this.intensity = this.pressure.update(dt, {
        enemies: state.enemies.length,
        progress: state.mods.finalWave > 0 ? state.wave / state.mods.finalWave : 0,
        active: fighting,
      });
    }

    // theme for this screen
    const key = ph === 'menu' ? 'menu' : `${state.config.map ?? 'scar'}:${state.config.map === 'gen' ? state.config.mapSeed ?? 0 : 0}`;
    const cur = this.decks[this.decks.length - 1];
    if (!cur || cur.key !== key) {
      this.switchTo(key === 'menu' ? THEMES.menu : themeFor(state.config.map, state.config.map === 'gen' ? state.config.mapSeed ?? 0 : 0), key);
    }

    this.applyMix(now);
    this.schedule(now);
    this.playCue(now);
    this.reap(now);
  }

  /** Boss stingers (P3-E): `arrive` when a Sand Colossus spawns, `fall` when it dies. */
  stinger(kind: 'arrive' | 'fall'): void {
    const v = this.e.voice({ id: 'stinger', bus: 'music', gain: 0.9, reverb: 0.5 });
    if (!v) return;
    const t = v.t;
    if (kind === 'arrive') { // brass-like stabs falling a tritone, over a sub swell
      const notes = [146.8, 138.6, 103.8];
      notes.forEach((f, i) => {
        const s = t + i * 0.32;
        const lp = v.filter('lowpass', 1400, 1.5, v.env(v.out, 0.5, s, 0.02, i === 2 ? 1.6 : 0.34));
        for (const det of [-9, 0, 9]) v.osc('sawtooth', f, null, s, i === 2 ? 1.62 : 0.36, lp, det);
        v.osc('sawtooth', f / 2, null, s, i === 2 ? 1.62 : 0.36, lp);
      });
      v.osc('sine', 36.7, null, t, 2.4, v.env(v.out, 0.8, t, 0.6, 1.8));
    } else { // triumphant rise into a major chord
      [293.7, 370, 440, 587.3, 740].forEach((f, i) => {
        const s = t + i * 0.1;
        const lp = v.filter('lowpass', 3200, 1, v.env(v.out, 0.35, s, 0.005, 0.45));
        v.osc('sawtooth', f, null, s, 0.47, lp, -5);
        v.osc('sawtooth', f, null, s, 0.47, lp, 5);
      });
      const c = t + 0.5;
      const lp = v.filter('lowpass', 2600, 1, v.env(v.out, 0.5, c, 0.03, 2.6));
      for (const f of [146.8, 220, 293.7, 370, 440]) v.osc('sawtooth', f, null, c, 2.62, lp, (this.res.rnd() - 0.5) * 12);
      v.osc('sine', 73.4, null, c, 2.4, v.env(v.out, 0.8, c, 0.01, 2.4));
    }
  }

  snapshot(): MusicSnapshot {
    const cur = this.decks[this.decks.length - 1];
    return {
      theme: cur ? cur.theme.id : '', mode: this.mode, paused: this.paused, intensity: this.intensity, limiter: this.lim.reduction, boss: this.boss,
      decks: this.decks.length, voices: this.pool.active(this.e.ctx.currentTime), dropped: this.pool.dropped,
    };
  }

  // ------------------------------------------------------------------------------------------------ internals

  private switchTo(theme: Theme, key: string): void {
    const ctx = this.e.ctx;
    const now = ctx.currentTime;
    // at most one deck fading out: a third request cuts the oldest quickly
    while (this.decks.length > 1) this.kill(this.decks.shift()!, now);
    const old = this.decks[0];
    let start = now + 0.06;
    if (old) {
      const bar = old.clock.nextBar();
      if (bar - now <= 1.6) start = Math.max(start, bar); // change on the old theme's bar line when it is close
      old.out.gain.cancelScheduledValues(now);
      old.out.gain.setValueAtTime(old.out.gain.value, now);
      old.out.gain.setTargetAtTime(0, start, XFADE / 4);
      old.stopAt = start + XFADE;
      old.dieAt = start + XFADE + 1.5;
    }
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, now);
    out.gain.setValueAtTime(0, start);
    out.gain.linearRampToValueAtTime(1, start + (old ? XFADE : 1.2));
    out.connect(this.input);
    const level = ctx.createGain();
    level.gain.value = dbGain(levelDb(theme, this.mode, this.intensity));
    level.connect(out);
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2400;
    tone.Q.value = 0.5;
    tone.connect(level);
    const layers = {} as Record<Layer, GainNode>;
    for (const l of LAYERS) {
      const g = ctx.createGain();
      g.gain.value = this.mix[l];
      // drums bypass the tone filter so they keep their attack at low intensity
      g.connect(l === 'kick' || l === 'low' || l === 'high' || l === 'boss' ? level : tone);
      layers[l] = g;
    }
    this.decks.push({
      theme, key, clock: new StepClock(theme.stepDur, theme.steps, start), out, tone, level, layers,
      stopAt: Infinity, dieAt: Infinity,
    });
    this.applied = null;
  }

  private applyMix(now: number): void {
    this.mix = layerTargets(this.mode, this.intensity);
    const toneF = this.mode === 'menu' ? 3200 : this.mode === 'calm' ? 2200 : this.mode === 'end' ? 1100 : 1600 + 8000 * this.intensity;
    const prev = this.applied;
    for (const d of this.decks) {
      if (d.stopAt !== Infinity) continue;
      const level = dbGain(levelDb(d.theme, this.mode, this.intensity));
      if (Math.abs(d.level.gain.value - level) > 0.01) d.level.gain.setTargetAtTime(level, now, LAYER_TC);
      for (const l of LAYERS) {
        if (prev && Math.abs(prev[l] - this.mix[l]) < 0.01) continue;
        d.layers[l].gain.setTargetAtTime(this.mix[l], now, LAYER_TC);
      }
      if (!prev || Math.abs(d.tone.frequency.value - toneF) > 50) d.tone.frequency.setTargetAtTime(toneF, now, 0.8);
    }
    if (!prev || LAYERS.some((l) => Math.abs(prev[l] - this.mix[l]) >= 0.01)) this.applied = { ...this.mix };
  }

  private schedule(now: number): void {
    const ctl = { mode: this.mode, intensity: this.intensity, mix: this.mix, boss: this.boss };
    for (const d of this.decks) {
      if (now >= d.stopAt) continue;
      const th = d.theme;
      d.clock.run(now, now + LOOKAHEAD, (bar, step, t) => {
        if (t >= d.stopAt) return;
        const at = t + (step % 2 === 1 ? th.swing * th.stepDur : 0);
        for (const ev of composeStep(th, bar, step, ctl)) this.play(d.layers[ev.layer], ev, at, th);
      });
    }
  }

  private play(dest: AudioNode, ev: NoteEvent, t: number, th: Theme): void {
    if (!this.pool.acquire(t, t + ev.dur + 0.2, priorityOf(ev.inst))) return;
    playNote(this.e.ctx, dest, ev, t + ev.at, th, this.res);
  }

  /** Victory: a rising major arpeggio onto the tonic chord. Defeat: the mode falling to the tonic over a low hit. */
  private playCue(now: number): void {
    const c = this.cue;
    if (!c || c.at > now + LOOKAHEAD) return;
    this.cue = null;
    const d = this.decks[this.decks.length - 1];
    if (!d || d.key === 'menu') return;
    const th = d.theme;
    const t = Math.max(c.at, now + 0.02);
    const sd = 0.16;
    const top = th.root + 36;
    const notes = c.won ? [top, top + 4, top + 7, top + 12] : [4, 3, 1, 0].map((g) => degree(th.mode, top, g));
    const step = c.won ? sd : sd * 1.8;
    notes.forEach((m, i) => {
      const last = i === notes.length - 1;
      this.play(this.cueBus, { inst: 'lead', layer: 'lead', notes: [m], at: 0, dur: last ? 1.6 : step * 0.95, vel: 1 }, t + i * step, th);
    });
    const ct = t + notes.length * step - step;
    const chord = c.won ? [th.root + 24, th.root + 28, th.root + 31] : triad(th.mode, th.root + 12, 0);
    this.play(this.cueBus, { inst: 'pad', layer: 'pad', notes: chord, at: 0, dur: 3.2, vel: 1.3 }, ct, th);
    this.play(this.cueBus, { inst: c.won ? 'kick' : 'bossTom', layer: 'kick', notes: [0], at: 0, dur: 0.5, vel: 1 }, ct, th);
  }

  private reap(now: number): void {
    if (this.dying.length) {
      this.dying = this.dying.filter((d) => {
        if (now <= d.dieAt) return true;
        this.disconnect(d);
        return false;
      });
    }
    for (let i = this.decks.length - 2; i >= 0; i--) {
      const d = this.decks[i];
      if (now > d.dieAt) { this.decks.splice(i, 1); this.disconnect(d); }
    }
  }

  private kill(d: Deck, now: number): void {
    d.out.gain.cancelScheduledValues(now);
    d.out.gain.setValueAtTime(d.out.gain.value, now);
    d.out.gain.linearRampToValueAtTime(0, now + 0.3);
    d.stopAt = now;
    d.dieAt = now + 0.4;
    this.dying.push(d);
  }

  private disconnect(d: Deck): void {
    for (const n of [d.out, d.level, d.tone, ...Object.values(d.layers)]) {
      try { n.disconnect(); } catch { /* ignore */ }
    }
  }
}
