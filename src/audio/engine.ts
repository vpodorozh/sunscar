// WebAudio engine: context, bus graph, reverb, shared buffers and voice management (DESIGN §11).

export type BusName = 'sfx' | 'sfxDry' | 'ui' | 'ambience' | 'music';

export type SoundId =
  | 'pulse' | 'gatling' | 'sabot' | 'mortarLaunch' | 'whistle'
  | 'explMed' | 'bomblet' | 'explBig' | 'arc' | 'lance' | 'prism'
  | 'flakPop' | 'flakBurst' | 'missile' | 'cryo' | 'cannon'
  | 'hit' | 'clank' | 'shieldHit' | 'shieldBreak'
  | 'deathSmall' | 'deathHeavy' | 'deathGiant' | 'overkill'
  | 'orbitalRiser' | 'orbitalImpact' | 'roar' | 'rumbleHit' | 'burrow'
  | 'alarm' | 'uiBuild' | 'uiUpgrade' | 'uiSell' | 'uiDeny' | 'uiClick'
  | 'pickup' | 'horn' | 'combo' | 'stun' | 'overcharge' | 'earlyCall' | 'stinger'
  | 'mech' // MAPS2 map mechanics (audio/mech.ts)
  | 'forge' | 'fortify' | 'wallGun' | 'plate' | 'flashRise' | 'flash'; // fort: audio/fort.ts

interface Limit { max: number; gap: number; high?: boolean }

/** Per-id voice caps and minimum retrigger interval (seconds). */
const LIMITS: Record<SoundId, Limit> = {
  pulse: { max: 6, gap: 0.035 },
  mech: { max: 4, gap: 0.05 },
  gatling: { max: 6, gap: 0.025 },
  sabot: { max: 3, gap: 0.08 },
  mortarLaunch: { max: 3, gap: 0.1 },
  whistle: { max: 3, gap: 0 },
  explMed: { max: 4, gap: 0.06 },
  bomblet: { max: 4, gap: 0.05 },
  explBig: { max: 2, gap: 0.15, high: true },
  arc: { max: 4, gap: 0.05 },
  lance: { max: 3, gap: 0.1 },
  prism: { max: 3, gap: 0.06 },
  flakPop: { max: 6, gap: 0.04 },
  flakBurst: { max: 6, gap: 0.04 },
  missile: { max: 3, gap: 0.07 },
  cryo: { max: 2, gap: 0.2 },
  cannon: { max: 2, gap: 0.1, high: true },
  hit: { max: 8, gap: 0.03 },
  clank: { max: 3, gap: 0.06 },
  shieldHit: { max: 4, gap: 0.05 },
  shieldBreak: { max: 3, gap: 0.06 },
  deathSmall: { max: 8, gap: 0.025 },
  deathHeavy: { max: 2, gap: 0.2, high: true },
  deathGiant: { max: 1, gap: 0, high: true },
  overkill: { max: 2, gap: 0.1 },
  orbitalRiser: { max: 1, gap: 0, high: true },
  orbitalImpact: { max: 1, gap: 0, high: true },
  roar: { max: 1, gap: 0, high: true },
  rumbleHit: { max: 2, gap: 0.3, high: true },
  burrow: { max: 1, gap: 0.3, high: true },
  alarm: { max: 1, gap: 0.3, high: true },
  uiBuild: { max: 2, gap: 0.05, high: true },
  uiUpgrade: { max: 2, gap: 0.05, high: true },
  uiSell: { max: 2, gap: 0.05, high: true },
  uiDeny: { max: 2, gap: 0.05, high: true },
  uiClick: { max: 2, gap: 0.05, high: true },
  pickup: { max: 4, gap: 0.02 },
  horn: { max: 1, gap: 0, high: true },
  combo: { max: 1, gap: 0, high: true },
  stun: { max: 2, gap: 0.15 },
  overcharge: { max: 1, gap: 0, high: true },
  earlyCall: { max: 1, gap: 0.1, high: true },
  stinger: { max: 1, gap: 0, high: true },
  forge: { max: 3, gap: 0.04, high: true },
  fortify: { max: 2, gap: 0.08, high: true },
  wallGun: { max: 3, gap: 0.1 },
  plate: { max: 2, gap: 0.08, high: true },
  flashRise: { max: 1, gap: 0, high: true },
  flash: { max: 1, gap: 0, high: true },
};

/** Global cap on simultaneous one-shot voices; low-priority sounds stop earlier to leave headroom. */
export const MAX_VOICES = 48;
const MAX_LOW_VOICES = 40;

const EPS = 0.0001;

/** Mix levels of the user-scalable buses at 100% volume. */
const BUS_GAIN = { sfxDry: 0.8, ui: 0.6, music: 0.3 } as const;

export interface VoiceOpts {
  id: SoundId;
  bus?: BusName;
  pan?: number;
  gain?: number;
  /** reverb send level (default 0.15 for sfx, 0 for ui) */
  reverb?: number;
}

/** User volumes, 0..1. `sfx` covers the sfx, sfxDry and ui buses (and their reverb sends). */
export interface Volumes { master: number; music: number; sfx: number }

/** A group of nodes that plays once and cleans itself up when all its sources have ended. */
export class Voice {
  readonly out: GainNode;
  readonly t: number;
  private nodes: AudioNode[] = [];
  private srcs: AudioScheduledSourceNode[] = [];
  private pending = 0;
  private done = false;
  endAt: number;

  constructor(private readonly eng: Engine, readonly id: SoundId, out: GainNode, t: number) {
    this.out = out;
    this.t = t;
    this.endAt = t;
    this.nodes.push(out);
  }

  get ctx(): AudioContext { return this.eng.ctx; }

  track<T extends AudioNode>(n: T): T {
    this.nodes.push(n);
    return n;
  }

  private addSrc(n: AudioScheduledSourceNode, start: number, stop: number): void {
    this.srcs.push(n);
    this.nodes.push(n);
    this.pending++;
    n.onended = () => {
      this.pending--;
      if (this.pending <= 0) this.finish();
    };
    n.start(start);
    n.stop(stop);
    if (stop > this.endAt) this.endAt = stop;
  }

  /** Gain node with a linear attack to `peak` then exponential decay to silence. Returns it; connect sources into it. */
  env(dest: AudioNode, peak: number, start: number, attack: number, decay: number): GainNode {
    const g = this.track(this.ctx.createGain());
    const p = Math.max(peak, EPS * 2);
    g.gain.setValueAtTime(EPS, start);
    g.gain.linearRampToValueAtTime(p, start + Math.max(attack, 0.001));
    g.gain.exponentialRampToValueAtTime(EPS, start + Math.max(attack, 0.001) + Math.max(decay, 0.005));
    g.connect(dest);
    return g;
  }

  /** Static gain stage; dest may be an AudioParam for modulation (FM / AM / vibrato). */
  gain(dest: AudioNode | AudioParam, value: number): GainNode {
    const g = this.track(this.ctx.createGain());
    g.gain.value = value;
    if (dest instanceof AudioParam) g.connect(dest);
    else g.connect(dest);
    return g;
  }

  osc(type: OscillatorType, f0: number, f1: number | null, start: number, dur: number, dest: AudioNode, detune = 0): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(f0, 1), start);
    if (f1 !== null && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), start + dur);
    if (detune) o.detune.value = detune;
    o.connect(dest);
    this.addSrc(o, start, start + dur + 0.02);
    return o;
  }

  noise(kind: 'white' | 'brown', start: number, dur: number, dest: AudioNode, rate = 1): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    const buf = kind === 'white' ? this.eng.white : this.eng.brown;
    s.buffer = buf;
    s.loop = true;
    s.playbackRate.value = rate;
    s.connect(dest);
    const offset = Math.random() * (buf.duration - 0.1);
    this.srcs.push(s);
    this.nodes.push(s);
    this.pending++;
    s.onended = () => {
      this.pending--;
      if (this.pending <= 0) this.finish();
    };
    s.start(start, offset);
    s.stop(start + dur + 0.02);
    if (start + dur + 0.02 > this.endAt) this.endAt = start + dur + 0.02;
    return s;
  }

  filter(type: BiquadFilterType, freq: number, q: number, dest: AudioNode): BiquadFilterNode {
    const f = this.track(this.ctx.createBiquadFilter());
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(dest);
    return f;
  }

  shaper(drive: 'soft' | 'hard', dest: AudioNode): WaveShaperNode {
    const w = this.track(this.ctx.createWaveShaper());
    w.curve = drive === 'soft' ? this.eng.curveSoft : this.eng.curveHard;
    w.oversample = '2x';
    w.connect(dest);
    return w;
  }

  /** Stop every source now (used by reset). */
  kill(): void {
    const now = this.ctx.currentTime;
    for (const s of this.srcs) {
      try { s.stop(now); } catch { /* not started / already stopped */ }
    }
    this.finish();
  }

  finish(): void {
    if (this.done) return;
    this.done = true;
    for (const n of this.nodes) {
      try { n.disconnect(); } catch { /* ignore */ }
    }
    for (const s of this.srcs) s.onended = null;
    this.nodes.length = 0;
    this.srcs.length = 0;
    this.eng.release(this);
  }
}

function makeCurve(drive: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const c = new Float32Array(n);
  const norm = Math.tanh(drive);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * drive) / norm;
  }
  return c;
}

export class Engine {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly buses: Record<BusName, GainNode>;
  /** ducking stage for regular sfx (orbital impact ducks everything else) */
  readonly duck: GainNode;
  readonly reverbIn: GainNode;
  readonly white: AudioBuffer;
  readonly brown: AudioBuffer;
  readonly curveSoft: Float32Array<ArrayBuffer>;
  readonly curveHard: Float32Array<ArrayBuffer>;

  private live = new Set<Voice>();
  private counts = new Map<SoundId, number>();
  private last = new Map<SoundId, number>();
  private muted: boolean;
  private vol: Volumes;

  constructor(ctx: AudioContext, muted: boolean, vol: Volumes = { master: 1, music: 1, sfx: 1 }) {
    this.ctx = ctx;
    this.muted = muted;
    this.vol = { ...vol };
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    comp.knee.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.12;
    comp.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = muted ? 0 : vol.master;
    this.master.connect(comp);

    const bus = (v: number, dest: AudioNode) => {
      const g = ctx.createGain();
      g.gain.value = v;
      g.connect(dest);
      return g;
    };
    const sfxDry = bus(BUS_GAIN.sfxDry * vol.sfx, this.master);
    this.duck = bus(1, sfxDry);
    this.buses = {
      sfx: this.duck,
      sfxDry,
      ui: bus(BUS_GAIN.ui * vol.sfx, this.master),
      ambience: bus(0.35, this.master),
      music: bus(BUS_GAIN.music * vol.music, this.master),
    };

    this.white = this.makeNoise(false);
    this.brown = this.makeNoise(true);
    this.curveSoft = makeCurve(3);
    this.curveHard = makeCurve(8);

    const conv = ctx.createConvolver();
    conv.buffer = this.makeImpulse(1.8);
    this.reverbIn = ctx.createGain();
    this.reverbIn.gain.value = 1;
    this.reverbIn.connect(conv);
    conv.connect(this.master);
  }

  private makeNoise(brown: boolean): AudioBuffer {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 2);
    const buf = this.ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) {
        b = (b + 0.02 * w) / 1.02;
        d[i] = b * 3.5;
      } else d[i] = w;
    }
    return buf;
  }

  private makeImpulse(seconds: number): AudioBuffer {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3) * Math.exp(-t * 3);
      }
    }
    return buf;
  }

  get now(): number { return this.ctx.currentTime + 0.005; }

  voiceCount(): number { return this.live.size; }

  /** Allocate a voice, or null when the per-id / global limits drop it. */
  voice(o: VoiceOpts): Voice | null {
    const lim = LIMITS[o.id];
    const now = this.ctx.currentTime;
    const count = this.counts.get(o.id) ?? 0;
    if (count >= lim.max) return null;
    const last = this.last.get(o.id);
    if (last !== undefined && now - last < lim.gap) return null;
    if (this.live.size >= (lim.high ? MAX_VOICES : MAX_LOW_VOICES)) return null;

    this.last.set(o.id, now);
    this.counts.set(o.id, count + 1);
    const busName: BusName = o.bus ?? 'sfx';
    const out = this.ctx.createGain();
    out.gain.value = o.gain ?? 1;
    const v = new Voice(this, o.id, out, this.now);
    this.live.add(v);

    let tail: AudioNode = out;
    const pan = o.pan ?? 0;
    if (pan !== 0) {
      const p = v.track(this.ctx.createStereoPanner());
      p.pan.value = Math.max(-0.7, Math.min(0.7, pan));
      out.connect(p);
      tail = p;
    }
    tail.connect(this.buses[busName]);
    const send = o.reverb ?? (busName === 'ui' ? 0 : 0.15);
    if (send > 0) {
      const s = v.track(this.ctx.createGain());
      s.gain.value = send * (busName === 'ui' ? BUS_GAIN.ui : BUS_GAIN.sfxDry) * this.vol.sfx;
      tail.connect(s);
      s.connect(this.reverbIn);
    }
    return v;
  }

  release(v: Voice): void {
    if (!this.live.delete(v)) return;
    const c = (this.counts.get(v.id) ?? 1) - 1;
    this.counts.set(v.id, Math.max(0, c));
  }

  /** Safety net for voices whose 'ended' never fired (e.g. context suspended mid-play). */
  sweep(): void {
    const t = this.ctx.currentTime;
    for (const v of [...this.live]) if (t > v.endAt + 1) v.finish();
  }

  killAll(): void {
    for (const v of [...this.live]) v.kill();
  }

  /** Duck regular sfx by `db` for `hold` seconds starting at `at`. */
  duckSfx(at: number, db: number, hold: number): void {
    const g = this.duck.gain;
    const low = Math.pow(10, db / 20);
    g.cancelScheduledValues(at);
    g.setValueAtTime(g.value, at);
    g.linearRampToValueAtTime(low, at + 0.02);
    g.setValueAtTime(low, at + hold);
    g.linearRampToValueAtTime(1, at + hold + 0.25);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.ramp(this.master.gain, muted ? 0 : this.vol.master, 0.12);
  }

  setVolumes(v: Volumes): void {
    this.vol = { ...v };
    this.ramp(this.master.gain, this.muted ? 0 : v.master, 0.05);
    this.ramp(this.buses.sfxDry.gain, BUS_GAIN.sfxDry * v.sfx, 0.05);
    this.ramp(this.buses.ui.gain, BUS_GAIN.ui * v.sfx, 0.05);
    this.ramp(this.buses.music.gain, BUS_GAIN.music * v.music, 0.05);
  }

  private ramp(g: AudioParam, to: number, seconds: number): void {
    const t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(to, t + seconds);
  }
}
