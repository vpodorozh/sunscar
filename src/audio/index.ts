// SUNSCAR audio: fully synthesised WebAudio (DESIGN §11). Public API consumed by the app layer.
import type { GameEvent, GameState } from '../sim/types';
import { Engine } from './engine';
import { Ambience } from './ambience';
import { Music } from './music';
import { Sfx } from './sfx';
import * as S from './synth';

export interface AudioView {
  state: GameState;
  /** screen-space pan for a world XZ point, already in -1..1 (you clamp to ±0.7 per spec) */
  panOf(x: number, z: number): number;
  speed: number; // game speed multiplier (1,2,...,16). At speed > 2 thin out / skip per-shot sounds heavily.
}
export type UiSound = 'build' | 'upgrade' | 'sell' | 'deny' | 'click';
export interface AudioSystem {
  /** Call from a user gesture (START click / any first pointerdown / keydown). Lazily creates + resumes the AudioContext. No-op if disabled. */
  resume(): void;
  setMuted(muted: boolean): void; // ramps master gain; must not create the context
  readonly muted: boolean;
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
  resume(): void {}
  setMuted(muted: boolean): void { this.muted = muted; }
  handle(): void {}
  update(): void {}
  ui(): void {}
  voiceCount(): number { return 0; }
  reset(): void {}
}

interface Live { eng: Engine; sfx: Sfx; amb: Ambience; music: Music }

class WebAudioSystem implements AudioSystem {
  private _muted = false;
  private live: Live | null = null;
  private failed = false;
  private sweepT = 0;

  get muted(): boolean { return this._muted; }

  resume(): void {
    if (this.failed) return;
    try {
      if (!this.live) {
        const Ctor: typeof AudioContext | undefined =
          globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) { this.failed = true; return; }
        const ctx = new Ctor({ latencyHint: 'interactive' });
        const eng = new Engine(ctx, this._muted);
        this.live = { eng, sfx: new Sfx(eng), amb: new Ambience(eng), music: new Music(eng) };
      }
      const ctx = this.live.eng.ctx;
      if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    } catch {
      this.failed = true;
      this.live = null;
    }
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
    if (this.live) {
      try { this.live.eng.setMuted(muted); } catch { /* ignore */ }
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
    try { l.sfx.handle(events, view); } catch (err) { reportOnce(err); }
  }

  update(dt: number, view: AudioView): void {
    const l = this.running();
    if (!l) return;
    try {
      l.amb.update(view.state, view.panOf);
      l.music.update(Math.max(0, Math.min(0.25, dt)), view.state);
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
