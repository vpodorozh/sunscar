// Looped beds: wind + storm hiss, stasis hums, Leviathan rumble (DESIGN §11).
import type { GameState } from '../sim/types';
import { BOSS } from '../sim/data/enemies';
import type { Engine } from './engine';

const STORM_TC = 1.0; // setTargetAtTime constant => ~3 s crossfade
const HUM_GAIN = 0.04;
const MAX_HUMS = 3;

export class Ambience {
  private windGain: GainNode;
  private hissGain: GainNode;
  private humGain: GainNode;
  private humPan: StereoPannerNode;
  private rumbleGain: GainNode;
  private rumblePan: StereoPannerNode;
  private storm = false;

  constructor(private readonly e: Engine) {
    const ctx = e.ctx;
    const amb = e.buses.ambience;

    // --- wind: brown noise -> bandpass 400 (Q .8), 0.07 Hz LFO on frequency (250..700) and gain
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0001;
    this.windGain.gain.setTargetAtTime(1, ctx.currentTime, 1.5);
    this.windGain.connect(amb);
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 0.75;
    windLfoGain.connect(this.windGain);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 475;
    bp.Q.value = 0.8;
    bp.connect(windLfoGain);
    const wind = this.loopNoise('brown', 1);
    wind.connect(bp);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoF = ctx.createGain();
    lfoF.gain.value = 225;
    lfo.connect(lfoF);
    lfoF.connect(bp.frequency);
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.25;
    lfo.connect(lfoG);
    lfoG.connect(windLfoGain.gain);
    lfo.start();
    // a second, slower-breathing high layer for air
    const bp2 = ctx.createBiquadFilter();
    bp2.type = 'bandpass';
    bp2.frequency.value = 1200;
    bp2.Q.value = 1.2;
    const bp2g = ctx.createGain();
    bp2g.gain.value = 0.15;
    bp2.connect(bp2g);
    bp2g.connect(windLfoGain);
    const wind2 = this.loopNoise('brown', 1.7);
    wind2.connect(bp2);

    // --- storm hiss
    this.hissGain = ctx.createGain();
    this.hissGain.gain.value = 0;
    this.hissGain.connect(amb);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3500;
    hp.Q.value = 0.5;
    hp.connect(this.hissGain);
    this.loopNoise('white', 1).connect(hp);

    // --- stasis hum: sines 110 + 165 Hz, 4 Hz tremolo
    this.humPan = ctx.createStereoPanner();
    this.humPan.connect(e.buses.sfx);
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0;
    this.humGain.connect(this.humPan);
    const trem = ctx.createGain();
    trem.gain.value = 0.7;
    trem.connect(this.humGain);
    const tremLfo = ctx.createOscillator();
    tremLfo.frequency.value = 4;
    const tremDepth = ctx.createGain();
    tremDepth.gain.value = 0.3;
    tremLfo.connect(tremDepth);
    tremDepth.connect(trem.gain);
    tremLfo.start();
    for (const f of [110, 165]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      o.connect(trem);
      o.start();
    }

    // --- Leviathan rumble: brown noise lowpass 80 Hz + 28 Hz sine with slow LFO
    this.rumblePan = ctx.createStereoPanner();
    this.rumblePan.connect(e.buses.sfx);
    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0;
    this.rumbleGain.connect(this.rumblePan);
    const rlp = ctx.createBiquadFilter();
    rlp.type = 'lowpass';
    rlp.frequency.value = 80;
    rlp.Q.value = 0.9;
    const rn = ctx.createGain();
    rn.gain.value = 1.6;
    rlp.connect(rn);
    rn.connect(this.rumbleGain);
    this.loopNoise('brown', 0.8).connect(rlp);
    const sub = ctx.createOscillator();
    sub.frequency.value = 28;
    const subG = ctx.createGain();
    subG.gain.value = 0.5;
    sub.connect(subG);
    subG.connect(this.rumbleGain);
    const rlfo = ctx.createOscillator();
    rlfo.frequency.value = 0.3;
    const rlfoG = ctx.createGain();
    rlfoG.gain.value = 0.35;
    rlfo.connect(rlfoG);
    rlfoG.connect(subG.gain);
    sub.start();
    rlfo.start();
  }

  private loopNoise(kind: 'white' | 'brown', rate: number): AudioBufferSourceNode {
    const s = this.e.ctx.createBufferSource();
    s.buffer = kind === 'white' ? this.e.white : this.e.brown;
    s.loop = true;
    s.playbackRate.value = rate;
    s.start(0, Math.random() * 1.5);
    return s;
  }

  update(state: GameState, panOf: (x: number, z: number) => number): void {
    const t = this.e.ctx.currentTime;

    if (state.storm !== this.storm) {
      this.storm = state.storm;
      this.windGain.gain.setTargetAtTime(this.storm ? 2.5 : 1, t, STORM_TC);
      this.hissGain.gain.setTargetAtTime(this.storm ? 0.22 : 0, t, STORM_TC);
    }

    // stasis hums
    let n = 0, panSum = 0;
    for (const tr of state.turrets) {
      if (tr.type !== 'stasis') continue;
      if (n < MAX_HUMS) panSum += panOf(tr.x, tr.z);
      n++;
    }
    const audible = Math.min(MAX_HUMS, n);
    const inPlay = state.phase === 'playing' || state.phase === 'countdown';
    this.humGain.gain.setTargetAtTime(inPlay ? HUM_GAIN * audible : 0, t, 0.3);
    if (audible > 0) this.humPan.pan.setTargetAtTime(clampPan(panSum / audible), t, 0.2);

    // leviathan rumble: louder the closer a burrowed boss is to surfacing
    let target = 0, bx = 0, bz = 0;
    for (const en of state.enemies) {
      if (en.type !== 'leviathan') continue;
      const g = en.burrowed ? 0.25 + 0.75 * Math.min(1, en.cycleT / BOSS.burrowTime) : 0.35;
      if (g > target) { target = g; bx = en.x; bz = en.z; }
    }
    if (!inPlay) target = 0;
    this.rumbleGain.gain.setTargetAtTime(target * 0.55, t, 0.4);
    if (target > 0) this.rumblePan.pan.setTargetAtTime(clampPan(panOf(bx, bz)), t, 0.3);
  }
}

export function clampPan(p: number): number {
  if (!Number.isFinite(p)) return 0;
  return Math.max(-0.7, Math.min(0.7, p));
}
