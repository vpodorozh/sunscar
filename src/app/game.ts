// Game controller: owns the sim state, loop, bot and UI selection state.
import { botTick, createBot, type Bot } from '../sim/bot';
import * as cmd from '../sim/commands';
import { FIXED_DT } from '../sim/constants';
import { drainEvents } from '../sim/events';
import { createGame } from '../sim/state';
import { step } from '../sim/step';
import { toSnapshot } from '../sim/snapshot';
import type { GameConfig, GameEvent, GameState, Result, Snapshot, TurretType } from '../sim/types';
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

  constructor(readonly params: Params) {
    this.state = createGame(this.configFor(params.seed));
    this.bot = params.autoplay ? createBot() : null;
    this.loop = new GameLoop(() => this.stepOnce());
    this.loop.speed = params.speed;
    this.ui.muted = params.mute;
  }

  private configFor(seed: number): GameConfig {
    const c: GameConfig = { seed };
    if (this.params.wave !== null) c.startWave = this.params.wave;
    if (this.params.money !== null) c.startMoney = this.params.money;
    if (this.params.god) c.god = true;
    return c;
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
    if (this.pending.length) {
      const out = this.pending.concat(ev);
      this.pending = [];
      return out;
    }
    return ev;
  }

  /** Synchronous advance for tests: floor(seconds*60) steps, no hit-stop, no rendering. Events are discarded. */
  advance(seconds: number): Snapshot {
    const n = Math.max(0, Math.floor(seconds * 60 + 1e-6));
    for (let i = 0; i < n; i++) {
      this.stepOnce();
      if ((i & 255) === 255) this.state.events.length = 0;
    }
    this.state.events.length = 0;
    return this.snapshot();
  }

  snapshot(): Snapshot {
    return toSnapshot(this.state, { paused: this.loop.paused, speed: this.loop.speed });
  }

  private wrap(action: string, r: Result): Result {
    // keep command events for the presentation (commands run outside the loop)
    this.pending.push(...drainEvents(this.state));
    this.onResult(action, r);
    return r;
  }

  start(): Result { return this.wrap('start', cmd.startGame(this.state)); }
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

  /** RETRY: fresh game without a page reload, straight into the countdown. */
  restart(autoStart = true): void {
    const seed = this.params.seedGiven ? this.params.seed : randomSeed();
    this.state = createGame(this.configFor(seed));
    this.bot = this.params.autoplay ? createBot() : null;
    this.pending = [];
    this.loop.reset();
    this.loop.paused = false;
    Object.assign(this.ui, { hoverPad: null, selectedPad: null, armed: null, targeting: null, branchPrompt: false });
    this.onRestart();
    if (autoStart) this.start();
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
