// SUNSCAR audio: fully synthesised WebAudio (DESIGN §11). Public API consumed by the app layer.
import type { GameEvent, GameState } from '../sim/types';
import { Engine, type Volumes } from './engine';
import { Ambience } from './ambience';
import type { Music } from './music';
import { Sfx } from './sfx';
import * as S from './synth';

export interface AudioView {
  state: GameState;
  /** screen-space pan for a world XZ point, already in -1..1 (you clamp to ±0.7 per spec) */
  panOf(x: number, z: number): number;
  /** the run is on the pause screen (music ducks to its calm layers) */
  paused?: boolean;
  speed: number; // game speed multiplier (1,2,...,16). At speed > 2 thin out / skip per-shot sounds heavily.
}
export type UiSound = 'build' | 'upgrade' | 'sell' | 'deny' | 'click';
export interface AudioSystem {
  /** Call from a user gesture (START click / any first pointerdown / keydown). Lazily creates + resumes the AudioContext. No-op if disabled. */
  resume(): void;
  /** True once the context has been observed running (unlock listeners may then be dropped). */
  readonly unlocked: boolean;
  /** Page hidden: suspend the context (never creates one). */
  suspend(): void;
  /** Page visible again: resume an existing context if not muted (never creates one). */
  wake(): void;
  setMuted(muted: boolean): void; // ramps master gain; must not create the context
  readonly muted: boolean;
  /** User volumes 0..1; stored until the context exists, so they apply before the first sound. */
  setVolumes(v: Volumes): void;
  /** Drained sim events for this frame. Called once per rendered frame. */
  handle(events: readonly GameEvent[], view: AudioView): void;
  /** Per-frame: ambience, music, stasis hums, leviathan rumble loops. dt is real seconds. */
  update(dt: number, view: AudioView): void;
  ui(kind: UiSound): void;
  /** live one-shot voices currently playing (for leak checks) */
  voiceCount(): number;
  /** stop all one-shots (e.g. on restart); loops keep running */
  reset(): void;
}

class NullAudio implements AudioSystem {
  muted = false;
  readonly unlocked = true;
  resume(): void {}
  suspend(): void {}
  wake(): void {}
  setMuted(muted: boolean): void { this.muted = muted; }
  setVolumes(): void {}
  handle(): void {}
  update(): void {}
  ui(): void {}
  voiceCount(): number { return 0; }
  reset(): void {}
}

/** `music` is null until its lazy chunk (the sequencer and themes, fetched on the first unlock) has loaded. */
interface Live { eng: Engine; sfx: Sfx; amb: Ambience; music: Music | null }

class WebAudioSystem implements AudioSystem {
  private _muted = false;
  private vol: Volumes = { master: 1, music: 1, sfx: 1 };
  private live: Live | null = null;
  private failed = false;
  private sweepT = 0;
  private _unlocked = false;
  private hidden = false;

  get muted(): boolean { return this._muted; }
  get unlocked(): boolean { return this._unlocked; }

  resume(): void {
    if (this.failed) return;
    try {
      if (!this.live) {
        const Ctor: typeof AudioContext | undefined =
          globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) { this.failed = true; return; }
        // iOS: let the game play through the hardware silent switch (the in-game mute is the control)
        const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
        if (session) { try { session.type = 'playback'; } catch { /* ignore */ } }
        const ctx = new Ctor({ latencyHint: 'interactive' });
        const eng = new Engine(ctx, this._muted, this.vol);
        const live: Live = (this.live = { eng, sfx: new Sfx(eng), amb: new Ambience(eng), music: null });
        // the soundtrack is not needed for the first frame: keep it out of the initial download
        void import('./music').then((m) => {
          if (this.live === live) live.music = new m.Music(eng, { lite: liteDevice() });
        }, (err: unknown) => reportOnce(err));
        ctx.onstatechange = () => { if (ctx.state === 'running') this._unlocked = true; };
      }
      const ctx = this.live.eng.ctx;
      if (ctx.state === 'running') { this._unlocked = true; return; }
      // older iOS only unlocks after a buffer has been started inside the gesture
      try {
        const src = ctx.createBufferSource();
        src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
        src.connect(ctx.destination);
        src.start(0);
      } catch { /* ignore */ }
      void ctx.resume().then(() => { if (ctx.state === 'running') this._unlocked = true; }, () => undefined);
    } catch {
      this.failed = true;
      this.live = null;
    }
  }

  suspend(): void {
    this.hidden = true;
    const l = this.live;
    if (!l) return;
    try { if (l.eng.ctx.state === 'running') void l.eng.ctx.suspend().catch(() => undefined); } catch { /* ignore */ }
  }

  wake(): void {
    this.hidden = false;
    const l = this.live;
    if (!l || this._muted) return;
    // may be rejected without a gesture (iOS 'interrupted'); the gesture unlock listeners retry
    try { if (l.eng.ctx.state !== 'running') void l.eng.ctx.resume().catch(() => undefined); } catch { /* ignore */ }
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
    if (this.live) {
      try { this.live.eng.setMuted(muted); } catch { /* ignore */ }
      if (!muted && !this.hidden) this.wake();
    }
  }

  setVolumes(v: Volumes): void {
    this.vol = { master: v.master, music: v.music, sfx: v.sfx };
    if (this.live) {
      try { this.live.eng.setVolumes(this.vol); } catch { /* ignore */ }
    }
  }

  private running(): Live | null {
    const l = this.live;
    if (!l || l.eng.ctx.state !== 'running') return null;
    return l;
  }

  handle(events: readonly GameEvent[], view: AudioView): void {
    const l = this.running();
    if (!l || events.length === 0) return;
    try {
      l.sfx.handle(events, view);
      const music = l.music;
      if (music) {
        music.handle(events);
        for (const ev of events) { // boss stingers (P3-E)
          if (ev.t === 'spawn' && ev.type === 'colossus') music.stinger('arrive');
          else if (ev.t === 'death' && ev.type === 'colossus') music.stinger('fall');
        }
      }
    } catch (err) { reportOnce(err); }
  }

  update(dt: number, view: AudioView): void {
    const l = this.running();
    if (!l) return;
    try {
      l.amb.update(view.state, view.panOf);
      l.music?.update(Math.max(0, Math.min(0.25, dt)), view.state, !!view.paused);
      this.sweepT += dt;
      if (this.sweepT > 1) { this.sweepT = 0; l.eng.sweep(); }
    } catch (err) { reportOnce(err); }
  }

  ui(kind: UiSound): void {
    const l = this.running();
    if (!l) return;
    try {
      switch (kind) {
        case 'build': S.uiBuild(l.eng); break;
        case 'upgrade': S.uiUpgrade(l.eng); break;
        case 'sell': S.uiSell(l.eng); break;
        case 'deny': S.uiDeny(l.eng); break;
        case 'click': S.uiClick(l.eng); break;
      }
    } catch (err) { reportOnce(err); }
  }

  voiceCount(): number {
    return this.live ? this.live.eng.voiceCount() : 0;
  }

  reset(): void {
    if (!this.live) return;
    try {
      this.live.eng.killAll();
      this.live.sfx.reset();
    } catch (err) { reportOnce(err); }
  }
}

/** Weak / mobile devices get the lighter music arrangement (fewer oscillators, no vibrato LFOs). */
function liteDevice(): boolean {
  try {
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 8 : 8;
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    return cores <= 4 || coarse;
  } catch { return false; }
}

let reported = false;
function reportOnce(err: unknown): void {
  if (reported) return;
  reported = true;
  console.warn('[audio] error (further errors suppressed):', err);
}

/** disabled=true (the ?mute URL flag) => returns a no-op implementation that NEVER constructs an AudioContext. */
export function createAudio(opts: { disabled: boolean }): AudioSystem {
  return opts.disabled ? new NullAudio() : new WebAudioSystem();
}
