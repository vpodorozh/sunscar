// WebAudio instruments for the soundtrack. Each note is a handful of nodes that disconnect themselves once the
// last source ends. `lite` (weak devices) uses one oscillator per pad tone and no vibrato LFOs.
import { mtof } from './theory';
import type { NoteEvent } from './sequencer';
import type { Kit, Theme } from './themes';

export interface InstRes {
  white: AudioBuffer;
  brown: AudioBuffer;
  lite: boolean;
  rnd: () => number;
}

const EPS = 0.0001;

class Note {
  private nodes: AudioNode[] = [];
  private last: AudioScheduledSourceNode | null = null;
  private lastStop = -1;
  constructor(readonly ctx: BaseAudioContext, readonly res: InstRes) {}

  private keep<T extends AudioNode>(n: T): T { this.nodes.push(n); return n; }

  /** Percussive envelope: linear attack to `peak`, exponential decay. */
  env(dest: AudioNode, peak: number, t: number, a: number, d: number): GainNode {
    const g = this.keep(this.ctx.createGain());
    g.gain.setValueAtTime(EPS, t);
    g.gain.linearRampToValueAtTime(Math.max(peak, EPS * 2), t + a);
    g.gain.exponentialRampToValueAtTime(EPS, t + a + d);
    g.connect(dest);
    return g;
  }

  /** Sustained envelope: attack, hold at `peak`, linear release ending at t + dur. */
  hold(dest: AudioNode, peak: number, t: number, a: number, dur: number, r: number): GainNode {
    const g = this.keep(this.ctx.createGain());
    const rs = Math.max(t + a, t + dur - r);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, rs);
    g.gain.linearRampToValueAtTime(0, t + dur);
    g.connect(dest);
    return g;
  }

  gain(dest: AudioNode, v: number): GainNode {
    const g = this.keep(this.ctx.createGain());
    g.gain.value = v;
    g.connect(dest);
    return g;
  }

  filter(type: BiquadFilterType, f: number, q: number, dest: AudioNode): BiquadFilterNode {
    const n = this.keep(this.ctx.createBiquadFilter());
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    n.connect(dest);
    return n;
  }

  osc(type: OscillatorType, f: number, t: number, stop: number, dest: AudioNode, detune = 0): OscillatorNode {
    const o = this.keep(this.ctx.createOscillator());
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (detune) o.detune.value = detune;
    o.connect(dest);
    this.src(o, t, stop);
    return o;
  }

  noise(kind: 'white' | 'brown', t: number, stop: number, dest: AudioNode): AudioBufferSourceNode {
    const s = this.keep(this.ctx.createBufferSource());
    s.buffer = kind === 'white' ? this.res.white : this.res.brown;
    s.loop = true;
    s.connect(dest);
    this.src(s, t, stop, this.res.rnd() * 1.5);
    return s;
  }

  /** Vibrato LFO on a detune param, fading in after `delay`. Skipped on lite. */
  vibrato(p: AudioParam, rate: number, cents: number, t: number, stop: number, delay = 0.15): void {
    if (this.res.lite || stop - t < delay + 0.1) return;
    const depth = this.keep(this.ctx.createGain());
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(cents, t + delay + 0.2);
    depth.connect(p);
    this.osc('sine', rate, t, stop, depth);
  }

  private src(s: AudioScheduledSourceNode, t: number, stop: number, offset?: number): void {
    if (offset !== undefined) (s as AudioBufferSourceNode).start(t, offset);
    else s.start(t);
    s.stop(stop);
    if (stop >= this.lastStop) {
      if (this.last) this.last.onended = null;
      this.last = s;
      this.lastStop = stop;
      s.onended = () => this.dispose();
    }
  }

  private dispose(): void {
    for (const n of this.nodes) {
      try { n.disconnect(); } catch { /* ignore */ }
    }
    this.nodes.length = 0;
    this.last = null;
  }
}

function drum(n: Note, kit: Kit, part: 'kick' | 'low' | 'high', t: number, v: number, dest: AudioNode): void {
  if (part === 'kick') {
    const f0 = kit === 'frame' ? 88 : kit === 'metal' ? 55 : 62;
    const d = kit === 'frame' ? 0.26 : 0.38;
    const o = n.osc('sine', f0, t, t + d + 0.02, n.env(dest, v * 0.95, t, 0.004, d));
    o.frequency.exponentialRampToValueAtTime(f0 * 0.62, t + d * 0.8);
    n.noise('brown', t, t + 0.07, n.filter('lowpass', kit === 'frame' ? 420 : 700, 0.7, n.env(dest, v * 0.35, t, 0.002, 0.06)));
    return;
  }
  if (part === 'low') {
    if (kit === 'metal') { // anvil
      const bp = n.filter('bandpass', 2100, 3, n.env(dest, v * 0.22, t, 0.002, 0.2));
      n.osc('square', 523, t, t + 0.22, bp);
      n.osc('square', 787, t, t + 0.22, bp);
      n.osc('sine', 1046, t, t + 0.22, n.env(dest, v * 0.06, t, 0.002, 0.2));
      return;
    }
    const f0 = kit === 'frame' ? 210 : 128;
    const o = n.osc('sine', f0, t, t + 0.24, n.env(dest, v * (kit === 'frame' ? 0.35 : 0.6), t, 0.003, 0.22));
    o.frequency.exponentialRampToValueAtTime(f0 * 0.72, t + 0.2);
    n.noise('white', t, t + 0.1, n.filter('bandpass', kit === 'frame' ? 1100 : 850, 1.4, n.env(dest, v * 0.3, t, 0.002, 0.09)));
    return;
  }
  if (kit === 'metal') {
    const e = n.env(dest, v * 0.05, t, 0.001, 0.07);
    n.osc('sine', 2637, t, t + 0.08, e);
    n.osc('sine', 3520, t, t + 0.08, e);
    n.noise('white', t, t + 0.04, n.filter('highpass', 7000, 0.7, n.env(dest, v * 0.08, t, 0.001, 0.03)));
  } else if (kit === 'frame') { // shaker
    n.noise('white', t, t + 0.06, n.filter('highpass', 6000, 0.7, n.env(dest, v * 0.13, t, 0.012, 0.04)));
  } else { // tek
    n.noise('white', t, t + 0.06, n.filter('bandpass', 3400, 2, n.env(dest, v * 0.3, t, 0.001, 0.05)));
  }
}

function lead(n: Note, th: Theme, m: number, t: number, dur: number, v: number, dest: AudioNode): void {
  const f = mtof(m);
  const stop = t + dur + 0.15;
  switch (th.lead) {
    case 'reed': {
      const g = n.hold(dest, v * 0.075, t, 0.04, dur + 0.12, 0.12);
      const lp = n.filter('lowpass', 1900, 2.2, g);
      const o = n.osc('square', f, t, stop, lp);
      o.detune.setValueAtTime(-45, t);
      o.detune.linearRampToValueAtTime(0, t + 0.07);
      n.vibrato(o.detune, 5.6, 14, t, stop);
      return;
    }
    case 'whistle': case 'flute': case 'ney': {
      const peak = th.lead === 'whistle' ? 0.12 : 0.13;
      const g = n.hold(dest, v * peak, t, th.lead === 'ney' ? 0.09 : 0.03, dur + 0.15, 0.15);
      const o = n.osc(th.lead === 'flute' ? 'triangle' : 'sine', f, t, stop, g);
      if (th.lead === 'ney') { o.detune.setValueAtTime(-60, t); o.detune.linearRampToValueAtTime(0, t + 0.12); }
      n.vibrato(o.detune, th.lead === 'whistle' ? 6.2 : 4.8, th.lead === 'ney' ? 18 : 10, t, stop);
      if (th.lead !== 'whistle') { // breath
        const b = n.hold(dest, v * (th.lead === 'ney' ? 0.05 : 0.03), t, 0.05, dur + 0.1, 0.1);
        n.noise('white', t, stop, n.filter('bandpass', f * 2, 6, b));
      }
      return;
    }
    case 'brass': {
      const g = n.hold(dest, v * 0.06, t, 0.03, dur + 0.1, 0.1);
      const lp = n.filter('lowpass', 700, 1.2, g);
      lp.frequency.setValueAtTime(700, t);
      lp.frequency.linearRampToValueAtTime(2600, t + 0.06);
      lp.frequency.exponentialRampToValueAtTime(1300, t + 0.35);
      n.osc('sawtooth', f, t, stop, lp, -6);
      if (!n.res.lite) n.osc('sawtooth', f, t, stop, lp, 6);
      return;
    }
    case 'oud': { // tremolo-picked on long notes
      const picks = Math.max(1, Math.min(8, Math.round(dur / 0.13)));
      const gap = dur / picks;
      for (let k = 0; k < picks; k++) {
        const s = t + k * gap;
        const d = k === picks - 1 ? 0.5 : gap + 0.05;
        const lp = n.filter('lowpass', 2600, 1, n.env(dest, v * (k === 0 ? 0.13 : 0.09), s, 0.003, d));
        lp.frequency.setValueAtTime(2600, s);
        lp.frequency.exponentialRampToValueAtTime(700, s + d);
        n.osc('sawtooth', f, s, s + d + 0.02, lp);
      }
      return;
    }
  }
}

/** Play one sequencer event at time `t` into `dest`. */
export function playNote(ctx: BaseAudioContext, dest: AudioNode, ev: NoteEvent, t: number, th: Theme, res: InstRes): void {
  const n = new Note(ctx, res);
  const v = ev.vel;
  const m = ev.notes[0];
  switch (ev.inst) {
    case 'kick': case 'low': case 'high':
      drum(n, th.kit, ev.inst, t, v, dest);
      return;
    case 'pad': {
      const type: OscillatorType = th.pad === 'saw' ? 'sawtooth' : th.pad === 'square' ? 'square' : 'triangle';
      const lp = n.filter('lowpass', th.pad === 'tri' ? 1600 : th.pad === 'square' ? 750 : 950, 0.7,
        n.hold(dest, 1, t, 0.9, ev.dur, 0.7));
      const per = (th.pad === 'tri' ? 0.13 : 0.065) * (res.lite ? 1.5 : 1);
      for (const note of ev.notes) {
        const g = n.gain(lp, per * v);
        const f = mtof(note);
        if (res.lite) n.osc(type, f, t, t + ev.dur + 0.02, g);
        else {
          n.osc(type, f, t, t + ev.dur + 0.02, g, -8);
          n.osc(type, f, t, t + ev.dur + 0.02, g, 8);
        }
      }
      return;
    }
    case 'bass': {
      const f = mtof(m);
      const e = n.env(dest, v * 0.34, t, 0.006, ev.dur + 0.1);
      if (th.bassTone === 'sine') {
        n.osc('sine', f, t, t + ev.dur + 0.14, e);
        n.osc('triangle', f * 2, t, t + ev.dur + 0.14, n.gain(e, 0.18));
      } else {
        const lp = n.filter('lowpass', 900, 3, e);
        lp.frequency.setValueAtTime(1100, t);
        lp.frequency.exponentialRampToValueAtTime(220, t + ev.dur + 0.1);
        n.osc(th.bassTone === 'saw' ? 'sawtooth' : 'square', f, t, t + ev.dur + 0.14, n.gain(lp, 0.7));
      }
      return;
    }
    case 'arp': {
      const f = mtof(m);
      if (th.arpTone === 'bell' || th.arpTone === 'glass') {
        const d = th.arpTone === 'bell' ? 0.9 : 0.45;
        const e = n.env(dest, v * 0.085, t, 0.002, d);
        n.osc('sine', f, t, t + d + 0.02, e);
        n.osc('sine', f * (th.arpTone === 'bell' ? 2.76 : 4.2), t, t + d * 0.5, n.env(dest, v * 0.03, t, 0.001, d * 0.4));
      } else {
        const d = th.arpTone === 'kanun' ? 0.38 : 0.3;
        const lp = n.filter('lowpass', 3200, 1.5, n.env(dest, v * 0.1, t, 0.002, d));
        lp.frequency.setValueAtTime(th.arpTone === 'kanun' ? 4200 : 2400, t);
        lp.frequency.exponentialRampToValueAtTime(500, t + d);
        n.osc(th.arpTone === 'kanun' ? 'sawtooth' : 'triangle', f, t, t + d + 0.02, lp);
        if (th.arpTone === 'pluck') n.osc('sawtooth', f, t, t + d + 0.02, n.gain(lp, 0.35));
      }
      return;
    }
    case 'lead':
      lead(n, th, m, t, ev.dur, v, dest);
      return;
    case 'bossTom': {
      const o = n.osc('sine', 44, t, t + 0.5, n.env(dest, v * 0.75, t, 0.004, 0.46));
      o.frequency.exponentialRampToValueAtTime(29, t + 0.4);
      n.noise('brown', t, t + 0.09, n.filter('lowpass', 520, 0.7, n.env(dest, v * 0.35, t, 0.002, 0.08)));
      return;
    }
    case 'bossSub': {
      const f = Math.max(32, mtof(m));
      const o = n.osc('sine', f * 2, t, t + ev.dur, n.env(dest, v * 0.42, t, 0.01, ev.dur - 0.02));
      o.frequency.exponentialRampToValueAtTime(f, t + ev.dur * 0.6);
      return;
    }
    case 'bossBrass': {
      const f = mtof(m);
      const lp = n.filter('lowpass', 500, 1.5, n.hold(dest, v * 0.085, t, 0.02, ev.dur, 0.12));
      lp.frequency.setValueAtTime(450, t);
      lp.frequency.linearRampToValueAtTime(1700, t + 0.05);
      lp.frequency.exponentialRampToValueAtTime(650, t + ev.dur);
      const dets = res.lite ? [0] : [-9, 0, 9];
      for (const d of dets) n.osc('sawtooth', f, t, t + ev.dur + 0.02, lp, d);
      n.osc('sawtooth', f / 2, t, t + ev.dur + 0.02, lp);
      return;
    }
    case 'bossGroan': {
      const lp = n.filter('lowpass', 380, 1.2, n.hold(dest, v * 0.09, t, 1.2, ev.dur, 0.6));
      n.osc('sawtooth', mtof(m), t, t + ev.dur + 0.02, lp);
      return;
    }
  }
}
