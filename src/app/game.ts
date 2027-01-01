// Game controller: owns the sim state, loop, bot and UI selection state.
import { botTick, createBot, type Bot } from '../sim/bot';
import * as cmd from '../sim/commands';
import { FIXED_DT } from '../sim/constants';
import { drainEvents } from '../sim/events';
import { createGame } from '../sim/state';
import { step } from '../sim/step';
import { toSnapshot } from '../sim/snapshot';
import type { GameConfig, GameEvent, GameState, Result, Snapshot, TurretType } from '../sim/types';
import { bus as appBus, type AppBus } from './bus';
import { GameLoop } from './loop';
import { randomSeed, type Params } from './params';

export interface UiState {
  hoverPad: number | null;
  selectedPad: number | null;
  armed: TurretType | null;
  targeting: 'orbital' | null;
  branchPrompt: boolean;
  muted: boolean;
}

export type ResultListener = (action: string, r: Result) => void;

export class Game {
  state: GameState;
  bot: Bot | null;
  readonly loop: GameLoop;
  readonly ui: UiState = { hoverPad: null, selectedPad: null, armed: null, targeting: null, branchPrompt: false, muted: false };
  /** Events produced outside the frame loop that the presentation should still see. */
  private pending: GameEvent[] = [];
  simMs = 0;
  onResult: ResultListener = () => {};
  onRestart: () => void = () => {};
  /** One-shot config patch for the next run (setNextRunConfig). */
  private nextConfig: Partial<GameConfig> | null = null;
  /** Per-run bus bookkeeping (not in sim state). */
  private runStarted = false;
  private firstShotSeen = false;
  private runEnded = false;

  constructor(readonly params: Params, readonly bus: AppBus = appBus) {
    this.state = createGame(this.configFor(params.seed));
    this.bot = params.autoplay ? createBot() : null;
    this.loop = new GameLoop(() => this.stepOnce());
    this.loop.speed = params.speed;
    this.ui.muted = params.mute;
  }

  private configFor(seed: number, patch?: Partial<GameConfig>): GameConfig {
    const c: GameConfig = { seed };
    if (this.params.wave !== null) c.startWave = this.params.wave;
    if (this.params.money !== null) c.startMoney = this.params.money;
    if (this.params.god) c.god = true;
    const merged: GameConfig = { ...c, ...this.nextConfig, ...patch, seed };
    this.nextConfig = null;
    for (const k of Object.keys(merged) as (keyof GameConfig)[]) if (merged[k] === undefined) delete merged[k];
    return merged;
  }

  /**
   * Config patch merged into the next run (restart()/newRun()); consumed once. While the current run is still on
   * the start screen (phase 'menu'), the menu state is rebuilt right away with the patch (same seed), so a patch set
   * before the first START applies to that run. Keys set to `undefined` remove a field.
   */
  setNextRunConfig(patch: Partial<GameConfig>): void {
    this.nextConfig = { ...this.nextConfig, ...patch };
    if (this.state.phase === 'menu' && !this.runStarted) {
      this.state = createGame(this.configFor(this.state.seed));
      this.pending = [];
      this.onRestart();
    }
  }

  // ---- app bus (OVERVIEW C-4) ----
  private noteRunStart(resumed: boolean): void {
    if (this.runStarted) return;
    this.runStarted = true;
    this.bus.emit({ e: 'run_start', config: this.state.config, resumed });
  }

  private resetRunFlags(): void {
    this.runStarted = false;
    this.firstShotSeen = false;
    this.runEnded = false;
  }

  /** Translate sim events to bus events. Every sim event passes here exactly once. */
  private observe(events: readonly GameEvent[]): void {
    if (!this.runStarted && this.state.phase !== 'menu') this.noteRunStart(false); // bot/autoplay started the run
    for (const e of events) {
      if ((e.t === 'fire' || e.t === 'cannonFire') && this.runStarted && !this.firstShotSeen) {
        this.firstShotSeen = true;
        this.bus.emit({ e: 'first_shot' });
      } else if (e.t === 'waveClear') {
        this.bus.emit({ e: 'wave_clear', wave: e.wave });
      } else if (e.t === 'gameOver' && !this.runEnded) {
        this.runEnded = true;
        this.bus.emit({ e: 'run_end', won: e.won, state: this.state });
      }
    }
  }

  stepOnce(): void {
    if (this.bot) botTick(this.bot, this.state);
    step(this.state, FIXED_DT);
  }

  /** Run the loop for a frame; returns events produced this frame. */
  frame(realDt: number): GameEvent[] {
    const t0 = performance.now();
    this.loop.frame(realDt);
    this.simMs = performance.now() - t0;
    const ev = drainEvents(this.state);
    this.observe(ev);
    if (this.pending.length) {
      const out = this.pending.concat(ev);
      this.pending = [];
      return out;
    }
    return ev;
  }

  /**
   * Synchronous advance for tests: floor(seconds*60) steps, no hit-stop, no rendering. Events reach the app bus
   * (observe) but not the presentation.
   */
  advance(seconds: number): Snapshot {
    const n = Math.max(0, Math.floor(seconds * 60 + 1e-6));
    for (let i = 0; i < n; i++) {
      this.stepOnce();
      if (this.state.events.length) {
        this.observe(this.state.events);
        this.state.events.length = 0;
      }
    }
    return this.snapshot();
  }

  snapshot(): Snapshot {
    return toSnapshot(this.state, { paused: this.loop.paused, speed: this.loop.speed });
  }

  private wrap(action: string, r: Result): Result {
    // keep command events for the presentation (commands run outside the loop)
    const ev = drainEvents(this.state);
    this.observe(ev);
    this.pending.push(...ev);
    this.onResult(action, r);
    return r;
  }

  start(): Result {
    const r = cmd.startGame(this.state);
    if (r.ok) this.noteRunStart(false);
    return this.wrap('start', r);
  }
  placeTurret(padId: number, type: TurretType): Result { return this.wrap('build', cmd.placeTurret(this.state, padId, type)); }
  upgradeTurret(id: number): Result { return this.wrap('upgrade', cmd.upgradeTurret(this.state, id)); }
  chooseBranch(id: number, b: 'A' | 'B'): Result { return this.wrap('upgrade', cmd.chooseBranch(this.state, id, b)); }
  sellTurret(id: number): Result { return this.wrap('sell', cmd.sellTurret(this.state, id)); }
  setTargetMode(id: number, m: Parameters<typeof cmd.setTargetMode>[2]): Result { return this.wrap('mode', cmd.setTargetMode(this.state, id, m)); }
  cycleTargetMode(id: number): Result { return this.wrap('mode', cmd.cycleTargetMode(this.state, id)); }
  callNextWave(): Result { return this.wrap('call', cmd.callNextWave(this.state)); }
  upgradeCannon(): Result { return this.wrap('cannon', cmd.upgradeCannon(this.state)); }
  fireCannon(x: number, z: number): Result { return this.wrap('fire', cmd.fireCannon(this.state, x, z)); }
  castOrbital(x: number, z: number): Result { return this.wrap('orbital', cmd.castOrbital(this.state, x, z)); }
  castOvercharge(): Result { return this.wrap('overcharge', cmd.castOvercharge(this.state)); }
  continueEndless(): Result { return this.wrap('continue', cmd.continueEndless(this.state)); }

  pause(on: boolean): void { this.loop.paused = on; }
  setSpeed(n: number): void { this.loop.speed = Math.min(16, Math.max(1, Math.floor(n) || 1)); }

  /** RETRY: fresh game without a page reload, straight into the countdown. Emits 'retry'. */
  restart(autoStart = true): void {
    this.bus.emit({ e: 'retry' });
    this.newRun(undefined, autoStart);
  }

  /** Fresh run with a config patch (on top of any setNextRunConfig patch). Does not emit 'retry'. */
  newRun(patch?: Partial<GameConfig>, autoStart = true): void {
    const seed = this.params.seedGiven ? this.params.seed : randomSeed();
    this.state = createGame(this.configFor(seed, patch));
    this.resetForNewState();
    if (autoStart) this.start();
  }

  /** Resume path: adopt a deserialized state. Resets loop and UI, calls onRestart, emits run_start{resumed:true}. */
  replaceState(s: GameState): void {
    this.state = s;
    this.resetForNewState();
    this.firstShotSeen = true; // a resumed run already fired; first_shot measures fresh runs only
    if (s.phase === 'won' || s.phase === 'lost') this.runEnded = true;
    if (s.phase !== 'menu') this.noteRunStart(true);
  }

  private resetForNewState(): void {
    this.bot = this.params.autoplay ? createBot() : null;
    this.pending = [];
    this.resetRunFlags();
    this.loop.reset();
    this.loop.paused = false;
    Object.assign(this.ui, { hoverPad: null, selectedPad: null, armed: null, targeting: null, branchPrompt: false });
    this.onRestart();
  }

  selectedTurret() {
    const pad = this.ui.selectedPad;
    if (pad === null) return undefined;
    const id = this.state.pads[pad]?.turretId;
    return id == null ? undefined : this.state.turrets.find((t) => t.id === id);
  }

  /** Hovered turret first, then selected (DESIGN §9: hovered-or-selected). */
  focusTurret() {
    const h = this.ui.hoverPad;
    if (h !== null) {
      const id = this.state.pads[h]?.turretId;
      if (id != null) return this.state.turrets.find((t) => t.id === id);
    }
    return this.selectedTurret();
  }
}
