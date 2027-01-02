// Sequencer core for the adaptive soundtrack: step clock, per-step composition, layer mix, voice budget, pressure.
// Pure (no WebAudio) so it is unit-tested with a fake clock.
import { degree, triad, voiceInto } from './theory';
import type { Theme } from './themes';

export const LAYERS = ['pad', 'bass', 'kick', 'low', 'high', 'arp', 'lead', 'boss'] as const;
export type Layer = (typeof LAYERS)[number];
export type LayerMix = Record<Layer, number>;

export type MusicMode = 'menu' | 'calm' | 'combat' | 'boss' | 'end';
export type BossKind = 'colossus' | 'leviathan' | null;

export type Inst =
  | 'pad' | 'bass' | 'arp' | 'lead'
  | 'kick' | 'low' | 'high'
  | 'bossBrass' | 'bossTom' | 'bossGroan' | 'bossSub';

export interface NoteEvent {
  inst: Inst; layer: Layer;
  /** MIDI notes (pad: a chord; others: one) */
  notes: number[];
  /** seconds from the step time */
  at: number; dur: number; vel: number;
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Target gain of every layer for a mode and intensity (0..1). */
export function layerTargets(mode: MusicMode, intensity: number): LayerMix {
  const i = clamp01(intensity);
  switch (mode) {
    case 'menu': return { pad: 0.9, bass: 0.55, kick: 0, low: 0.4, high: 0, arp: 0.5, lead: 0.8, boss: 0 };
    case 'calm': return { pad: 0.85, bass: 0.45, kick: 0.3, low: 0.2, high: 0.15, arp: 0.55, lead: 0.55, boss: 0 };
    case 'end': return { pad: 0.55, bass: 0.25, kick: 0, low: 0, high: 0, arp: 0, lead: 0, boss: 0 };
    case 'combat':
    case 'boss': {
      const j = mode === 'boss' ? Math.max(i, 0.7) : i;
      return {
        pad: 0.75 - 0.15 * j,
        bass: 0.6 + 0.4 * j,
        kick: 0.55 + 0.45 * j,
        low: 0.2 + 0.8 * smooth(0.12, 0.45, j),
        high: smooth(0.28, 0.7, j),
        arp: 0.35 + 0.5 * j,
        lead: mode === 'boss' ? 0.35 : smooth(0.4, 0.8, j) * 0.9,
        boss: mode === 'boss' ? 1 : 0,
      };
    }
  }
}

/** Deck gain in dB: the theme's trim, plus its combat lift growing with pressure (half of it as the wave starts). */
export function levelDb(th: Theme, mode: MusicMode, intensity: number): number {
  if (mode !== 'combat' && mode !== 'boss') return th.trim;
  const j = mode === 'boss' ? Math.max(intensity, 0.7) : clamp01(intensity);
  return th.trim + th.lift * (0.5 + 0.5 * j);
}

/** Drum-density cut: hits softer than this are skipped, so patterns fill in as pressure rises. */
export function densityCut(mode: MusicMode, intensity: number): number {
  if (mode === 'menu' || mode === 'end') return 0;
  if (mode === 'calm') return 0.8;
  const j = mode === 'boss' ? Math.max(intensity, 0.7) : intensity;
  return 0.75 * (1 - clamp01(j * 1.25));
}

/** Boss march positions (as fractions of a bar) with velocities; scaled onto any meter. */
const MARCH: readonly [number, number][] = [[0, 1], [3 / 16, 0.55], [6 / 16, 0.8], [8 / 16, 0.95], [11 / 16, 0.55], [14 / 16, 0.75]];

export interface StepCtl {
  mode: MusicMode;
  intensity: number;
  mix: LayerMix;
  boss: BossKind;
  /** layers below this gain are not scheduled at all (CPU) */
  gate?: number;
}

/** Chord (scale degree) sounding in `bar`. */
export function chordAt(th: Theme, bar: number): number {
  return th.prog[Math.floor(bar / th.barsPerChord) % th.prog.length];
}

/** Notes that start at (bar, step). Deterministic: same input, same output. */
export function composeStep(th: Theme, bar: number, step: number, c: StepCtl): NoteEvent[] {
  const out: NoteEvent[] = [];
  const gate = c.gate ?? 0.02;
  const on = (l: Layer): boolean => c.mix[l] > gate;
  const sd = th.stepDur;
  const chord = chordAt(th, bar);
  const cut = densityCut(c.mode, c.intensity);

  // pad: a voiced triad at each chord change, held across the chord with overlap
  if (on('pad') && step === 0 && bar % th.barsPerChord === 0) {
    const notes = voiceInto(triad(th.mode, th.root + 24, chord), th.root + 19);
    out.push({ inst: 'pad', layer: 'pad', notes, at: 0, dur: th.barDur * th.barsPerChord + 0.6, vel: 1 });
  }
  // drums
  const drum = (inst: 'kick' | 'low' | 'high', row: readonly number[], dur: number): void => {
    const v = row[step];
    if (v > 0 && v >= cut && on(inst)) out.push({ inst, layer: inst, notes: [0], at: 0, dur, vel: v });
  };
  drum('kick', th.kick, 0.4);
  drum('low', th.low, 0.25);
  drum('high', th.high, 0.08);
  // bass: degree offsets from the chord root, kept in a one-octave window above the tonic
  const b = th.bass[step];
  if (b !== null && on('bass') && (c.mode !== 'calm' || step === 0 || b === 0)) {
    let m = degree(th.mode, th.root, chord + b);
    while (m > th.root + 9) m -= 12;
    while (m < th.root - 3) m += 12;
    out.push({ inst: 'bass', layer: 'bass', notes: [m], at: 0, dur: sd * 1.8, vel: step === 0 ? 1 : 0.8 });
  }
  // arp: chord tones (0..2, 3..5 an octave up)
  const a = th.arp[step];
  if (a !== null && on('arp')) {
    const tones = triad(th.mode, th.root + 36 + th.arpOct * 12, chord);
    const m = tones[a % 3] + 12 * Math.floor(a / 3);
    out.push({ inst: 'arp', layer: 'arp', notes: [m], at: 0, dur: sd * 2.5, vel: 0.7 + 0.3 * ((step % 4) === 0 ? 1 : 0) });
  }
  // lead motif: 4-bar phrase = statement (2 bars) + answer (B motif, or the motif a third higher)
  if (on('lead')) {
    const phraseBar = bar % 4;
    const half = phraseBar % 2;
    const answer = phraseBar >= 2;
    // in calm, state the theme every other phrase only; in combat at full pressure, every phrase
    const phrase = Math.floor(bar / 4);
    const play = c.mode === 'calm' ? phrase % 2 === 0 : true;
    if (play) {
      const motif = answer && th.motifB ? th.motifB : th.motif;
      const shift = answer && !th.motifB ? 2 : 0;
      const local = half * th.steps + step;
      for (const n of motif) {
        if (n.step !== local) continue;
        const m = degree(th.mode, th.root + 36 + th.leadOct * 12, n.deg + shift);
        out.push({ inst: 'lead', layer: 'lead', notes: [m], at: 0, dur: n.len * sd, vel: 0.9 });
      }
    }
  }
  // boss layer
  if (c.boss && on('boss')) {
    for (const [f, v] of MARCH) {
      if (Math.round(f * th.steps) !== step) continue;
      if (c.boss === 'colossus') out.push({ inst: 'bossTom', layer: 'boss', notes: [0], at: 0, dur: 0.5, vel: v });
      else if (v >= 0.75) out.push({ inst: 'bossSub', layer: 'boss', notes: [th.root - 12], at: 0, dur: 0.7, vel: v });
    }
    // brass ostinato: tonic / flat-second (colossus) or tonic / tritone (leviathan), every half bar
    if (step === 0 || step === Math.round(th.steps / 2)) {
      const up = c.boss === 'colossus' ? 1 : 6;
      const m = th.root + 12 + (step === 0 ? 0 : up);
      out.push({ inst: 'bossBrass', layer: 'boss', notes: [m], at: 0, dur: sd * 3, vel: step === 0 ? 1 : 0.8 });
    }
    if (step === 0 && bar % 2 === 0) {
      const up = c.boss === 'colossus' ? 1 : 6;
      out.push({ inst: 'bossGroan', layer: 'boss', notes: [th.root + up], at: 0, dur: th.barDur * 2 + 0.3, vel: 1 });
    }
  }
  return out;
}

/** Sixteenth-step clock driven by the audio clock; schedules ahead and never burst-catches-up after a stall. */
export class StepClock {
  step = 0;
  bar = 0;
  constructor(public readonly stepDur: number, public readonly steps: number, public nextT: number) {}

  /** Call `cb` for every step that starts before `until`. Returns the number of steps emitted. */
  run(now: number, until: number, cb: (bar: number, step: number, t: number) => void): number {
    if (this.nextT < now - 0.05) { // stall (tab hidden, slow frame): skip whole steps, keep the grid and phase
      const skip = Math.ceil((now - this.nextT) / this.stepDur);
      this.advance(skip);
      this.nextT += skip * this.stepDur;
    }
    let n = 0;
    while (this.nextT < until) {
      cb(this.bar, this.step, this.nextT);
      this.nextT += this.stepDur;
      this.advance(1);
      n++;
    }
    return n;
  }

  /** Start time of the next bar line (the next step 0). */
  nextBar(): number {
    return this.step === 0 ? this.nextT : this.nextT + (this.steps - this.step) * this.stepDur;
  }

  private advance(k: number): void {
    const s = this.step + k;
    this.bar += Math.floor(s / this.steps);
    this.step = s % this.steps;
  }
}

/** Voice budget with priorities: low-priority notes are dropped first, well before the cap. */
export class VoicePool {
  private ends: number[] = [];
  dropped = 0;
  constructor(public max: number) {}

  /** priority 3 = structural (pad, bass, kick), 2 = melodic, 1 = decoration. */
  acquire(start: number, end: number, priority: 1 | 2 | 3): boolean {
    this.ends = this.ends.filter((e) => e > start);
    const reserve = priority === 3 ? 0 : priority === 2 ? 2 : Math.ceil(this.max * 0.25);
    if (this.ends.length >= this.max - reserve) { this.dropped++; return false; }
    this.ends.push(end);
    return true;
  }

  active(at: number): number {
    return this.ends.filter((e) => e > at).length;
  }
}

/** Wave pressure 0..1 from enemy count, recent leaks and run progress; rises fast, falls slowly. */
export class Pressure {
  value = 0;
  private heat = 0;

  leak(n = 1): void { this.heat = Math.min(1, this.heat + 0.22 * n); }

  update(dt: number, o: { enemies: number; progress: number; active: boolean }): number {
    this.heat *= Math.exp(-dt / 8);
    const target = o.active
      ? clamp01((1 - Math.exp(-o.enemies / 28)) * 0.8 + this.heat * 0.45 + clamp01(o.progress) * 0.15)
      : 0;
    const rate = target > this.value ? 1.6 : 0.3;
    this.value += (target - this.value) * Math.min(1, dt * rate);
    return this.value;
  }
}

/** Priority of an instrument for the voice budget. */
export function priorityOf(inst: Inst): 1 | 2 | 3 {
  switch (inst) {
    case 'pad': case 'bass': case 'kick': case 'bossTom': case 'bossGroan': return 3;
    case 'lead': case 'bossBrass': case 'bossSub': case 'low': return 2;
    default: return 1;
  }
}
