// Game controller: owns the sim state, loop, bot and UI selection state.
import { botTick, createBot, type Bot } from '../sim/bot';
import * as cmd from '../sim/commands';
import { FIXED_DT } from '../sim/constants';
import { drainEvents } from '../sim/events';
import { createGame } from '../sim/state';
import { step } from '../sim/step';
import { toSnapshot } from '../sim/snapshot';
import {
  isRecordableConfig, playbackStep, quantize, dequantize, startPlayback as beginPlayback, type Command, type LoggedCommand, type Playback, type Replay,
} from '../sim/replay';
import type { FortTrack } from '../sim/data/fortress';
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
  /** Turrets hidden from the build bar and hotkeys until bought in the Arsenal (features/turret-unlocks.ts). */
  lockedTurrets: ReadonlySet<TurretType>;
  /** fort: the Fortress Works panel is open (FORTRESS §3; features/fortress.ts). */
  fortOpen: boolean;
}

export type ResultListener = (action: string, r: Result) => void;

/**
 * Persistent run-config layers (PHASE2 §A.3, P2-A). Each phase-2 feature owns one layer; layers merge into EVERY new
 * run (RETRY included) in this order, later wins, then the one-shot setNextRunConfig patch on top:
 *   'modes'     P2-B select strip: map, length, difficulty, mutators
 *   'perks'     P2-C arsenal: perks (equipped)
 *   'challenge' P2-D daily / ?c= run code: full run options + perks: [] + seed (overrides the two above)
 * A layer may carry `seed`: the highest layer with a seed fixes the seed of every run while it is set (dailies and
 * challenge links replay the same seed on RETRY); otherwise ?seed= or a random seed per run.
 */
export const CONFIG_LAYERS = ['modes', 'perks', 'challenge'] as const;
export type ConfigLayerId = (typeof CONFIG_LAYERS)[number];

const PHASE_FAIL: Result = { ok: false, reason: 'phase' };
/** Commands kept per run (far above any real run; sim/replay MAX_COMMANDS bounds what a link may carry). */
const LOG_LIMIT = 50_000;

export class Game {
  state: GameState;
  bot: Bot | null;
  readonly loop: GameLoop;
  readonly ui: UiState = { hoverPad: null, selectedPad: null, armed: null, targeting: null, branchPrompt: false, muted: false, lockedTurrets: new Set(), fortOpen: false };
  /** Events produced outside the frame loop that the presentation should still see. */
  private pending: GameEvent[] = [];
  simMs = 0;
  onResult: ResultListener = () => {};
  onRestart: () => void = () => {};
  /** One-shot config patch for the next run (setNextRunConfig); kept across menu rebuilds, dropped at run start. */
  private nextConfig: Partial<GameConfig> | null = null;
  /** Persistent layers (setConfigLayer), merged in CONFIG_LAYERS order. */
  private layers: Partial<Record<ConfigLayerId, Partial<GameConfig>>> = {};
  /** Per-run bus bookkeeping (not in sim state). */
  private runStarted = false;
  private firstShotSeen = false;
  private runEnded = false;

  /**
   * Replay recording (P4-C): every successful player command of the current run, with the tick it was applied at.
   * Reset with each new state; `recordable` says whether the log can rebuild the run.
   */
  private log: LoggedCommand[] = [];
  /** False for a resumed run (replaceState): its log does not start at tick 0. */
  private recordOk = true;
  /** Set while a replay plays back (startPlayback): player commands fail with 'phase', no bus events, no profile. */
  private playback: Playback | null = null;

  /** Seed of the current run before any layer pinned one (restored when a seed-pinning layer is cleared in the menu). */
  private menuSeed: number;

  constructor(readonly params: Params, readonly bus: AppBus = appBus) {
    this.menuSeed = params.seed;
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
    let layered: Partial<GameConfig> = {};
    for (const id of CONFIG_LAYERS) if (this.layers[id]) layered = { ...layered, ...this.layers[id] };
    const merged: GameConfig = { ...c, ...layered, ...this.nextConfig, ...patch, seed };
    if (merged.map !== 'gen') delete merged.mapSeed; // P4-F: a generator seed only means something on 'gen'
    for (const k of Object.keys(merged) as (keyof GameConfig)[]) if (merged[k] === undefined) delete merged[k];
    return merged;
  }

  /**
   * Config patch merged into the next run (restart()/newRun()); consumed once, when that run actually starts
   * (run_start). While the current run is still on the start screen (phase 'menu'), the menu state is rebuilt right
   * away with the patch (same seed), so a patch set before the first START applies to that run — and it survives any
   * later menu rebuild (a mode / perk / daily layer change), so e.g. the first-run opening is not lost when the
   * player touches the select strip first. Keys set to `undefined` remove a field.
   */
  setNextRunConfig(patch: Partial<GameConfig>): void {
    this.nextConfig = { ...this.nextConfig, ...patch };
    this.rebuildMenuState();
  }

  /**
   * Set (or clear with null) a persistent config layer; applies to every later run and, while the start screen is
   * up (phase 'menu', run not started), rebuilds the menu state at once (same seed) so START plays it.
   */
  setConfigLayer(id: ConfigLayerId, patch: Partial<GameConfig> | null): void {
    if (patch) this.layers[id] = { ...patch };
    else delete this.layers[id];
    this.rebuildMenuState();
  }

  /** Current layer value (read-only copy), for features that need to know who overrides them. */
  configLayer(id: ConfigLayerId): Partial<GameConfig> | null {
    const l = this.layers[id];
    return l ? { ...l } : null;
  }

  /** Seed pinned by a config layer (highest layer wins), or null. */
  private layerSeed(): number | null {
    let seed: number | null = null;
    for (const id of CONFIG_LAYERS) if (typeof this.layers[id]?.seed === 'number') seed = this.layers[id]!.seed!;
    return seed;
  }

  private rebuildMenuState(): void {
    if (this.state.phase === 'menu' && !this.runStarted && !this.playback) {
      this.state = createGame(this.configFor(this.layerSeed() ?? this.menuSeed));
      this.pending = [];
      this.log = [];
      this.onRestart();
    }
  }

  // ---- app bus (OVERVIEW C-4) ----
  private noteRunStart(resumed: boolean): void {
    if (this.runStarted) return;
    this.runStarted = true;
    this.nextConfig = null; // the one-shot patch belongs to this run now
    this.bus.emit({ e: 'run_start', config: this.state.config, resumed });
  }

  private resetRunFlags(): void {
    this.runStarted = false;
    this.firstShotSeen = false;
    this.runEnded = false;
  }

  /** Translate sim events to bus events. Every sim event passes here exactly once. */
  private observe(events: readonly GameEvent[]): void {
    if (this.playback) return; // replays emit no bus events (nothing reaches the profile, telemetry or the portal)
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
    if (this.playback) { playbackStep(this.state, this.playback); return; }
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

  /**
   * Run a player command: refused during playback, else applied and, on success, logged with the tick it was
   * applied at (state.tick before the call).
   */
  private exec(action: string, c: Command, run: () => Result): Result {
    if (this.playback) return PHASE_FAIL;
    const tick = this.state.tick;
    const r = run();
    if (r.ok && this.log.length < LOG_LIMIT) this.log.push({ tick, cmd: c });
    else if (r.ok) this.recordOk = false; // absurdly long run: stop pretending it can be replayed
    return this.wrap(action, r);
  }

  start(): Result {
    if (this.playback) return PHASE_FAIL;
    const tick = this.state.tick;
    const r = cmd.startGame(this.state);
    if (r.ok) { this.log.push({ tick, cmd: { c: 'start' } }); this.noteRunStart(false); }
    return this.wrap('start', r);
  }
  placeTurret(padId: number, type: TurretType): Result { return this.exec('build', { c: 'placeTurret', pad: padId, type }, () => cmd.placeTurret(this.state, padId, type)); }
  upgradeTurret(id: number): Result { return this.exec('upgrade', { c: 'upgradeTurret', id }, () => cmd.upgradeTurret(this.state, id)); }
  chooseBranch(id: number, b: 'A' | 'B'): Result { return this.exec('upgrade', { c: 'chooseBranch', id, b }, () => cmd.chooseBranch(this.state, id, b)); }
  sellTurret(id: number): Result { return this.exec('sell', { c: 'sellTurret', id }, () => cmd.sellTurret(this.state, id)); }
  setTargetMode(id: number, m: Parameters<typeof cmd.setTargetMode>[2]): Result { return this.exec('mode', { c: 'setTargetMode', id, mode: m }, () => cmd.setTargetMode(this.state, id, m)); }
  cycleTargetMode(id: number): Result { return this.exec('mode', { c: 'cycleTargetMode', id }, () => cmd.cycleTargetMode(this.state, id)); }
  callNextWave(): Result { return this.exec('call', { c: 'callNextWave' }, () => cmd.callNextWave(this.state)); }
  upgradeCannon(): Result { return this.exec('cannon', { c: 'upgradeCannon' }, () => cmd.upgradeCannon(this.state)); }
  /** Target quantised to XZ_QUANTUM before the sim sees it, so a replay applies the identical numbers. */
  fireCannon(x: number, z: number): Result {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return this.playback ? PHASE_FAIL : this.wrap('fire', cmd.fireCannon(this.state, x, z)); // 'invalid'
    const qx = quantize(x);
    const qz = quantize(z);
    return this.exec('fire', { c: 'fireCannon', x: qx, z: qz }, () => cmd.fireCannon(this.state, dequantize(qx), dequantize(qz)));
  }
  castOrbital(x: number, z: number): Result {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return this.playback ? PHASE_FAIL : this.wrap('orbital', cmd.castOrbital(this.state, x, z));
    const qx = quantize(x);
    const qz = quantize(z);
    return this.exec('orbital', { c: 'castOrbital', x: qx, z: qz }, () => cmd.castOrbital(this.state, dequantize(qx), dequantize(qz)));
  }
  castOvercharge(): Result { return this.exec('overcharge', { c: 'castOvercharge' }, () => cmd.castOvercharge(this.state)); }
  /** MAPS2: the map's player action (Nightbloom: 0 = toggle the sand gate). */
  mapAction(id: number): Result { return this.exec('mapAction', { c: 'mapAction', id }, () => cmd.mapAction(this.state, id)); }
  /** P3-D Gauntlet: take a boon from the open draft (features/gauntlet.ts, debug hook). */
  chooseBoon(id: string): Result { return this.exec('boon', { c: 'chooseBoon', id }, () => cmd.chooseBoon(this.state, id)); }
  continueEndless(): Result { return this.exec('continue', { c: 'continueEndless' }, () => cmd.continueEndless(this.state)); }
  // fort: Fortress Works (FORTRESS §4.6)
  forge(): Result { return this.exec('forge', { c: 'forge' }, () => cmd.forge(this.state)); }
  fortify(track: FortTrack): Result { return this.exec('fortify', { c: 'fortify', track }, () => cmd.fortify(this.state, track)); }
  fireFlash(): Result { return this.exec('flash', { c: 'fireFlash' }, () => cmd.fireFlash(this.state)); }

  // ---- replays (P4-C) ----

  /** True while a replay plays back. */
  get replaying(): boolean { return this.playback !== null; }

  /** Can the current run's log rebuild it? Not for resumed runs, ?autoplay, or configs with debug fields. */
  get recordable(): boolean {
    return this.recordOk && !this.playback && !this.params.autoplay && isRecordableConfig(this.state.config);
  }

  /** The current run's command log (read-only view). */
  replayLog(): readonly LoggedCommand[] { return this.log; }

  /** The playback cursor (read-only; null when not replaying). */
  playbackInfo(): Readonly<Playback> | null { return this.playback; }

  /**
   * Watch a (validated) replay with the real renderer: fresh state from its config, the log fed by stepOnce.
   * Nothing reaches the bus or the profile; pause / setSpeed work; restart() leaves playback.
   */
  startPlayback(replay: Replay): void {
    const { state, pb } = beginPlayback(replay);
    this.state = state;
    this.resetForNewState();
    this.playback = pb;
  }

  /** Leave playback (no bus event) and return to a fresh start screen. */
  stopPlayback(): void {
    if (!this.playback) return;
    this.playback = null;
    this.newRun(undefined, false);
  }

  /**
   * MENU (RELEASE_REVIEW_1 B1): leave the current run (or a replay) for a fresh start screen, in every build. No
   * 'retry' and no run_end: the autosave is left as it is (features/menu.ts saves an unfinished run first), rewards of
   * a finished run were granted at its run_end, and the config layers (select strip, perks, daily) carry over.
   */
  toMenu(): void {
    if (this.playback) { this.stopPlayback(); return; }
    this.newRun(undefined, false);
  }

  pause(on: boolean): void { this.loop.paused = on; }
  setSpeed(n: number): void { this.loop.speed = Math.min(16, Math.max(1, Math.floor(n) || 1)); }

  /** RETRY: fresh game without a page reload, straight into the countdown. Emits 'retry'. */
  restart(autoStart = true): void {
    if (this.playback) { // leave playback WITHOUT 'retry' (resume would clear the autosave)
      this.playback = null;
      this.newRun(undefined, autoStart);
      return;
    }
    this.bus.emit({ e: 'retry' });
    this.newRun(undefined, autoStart);
  }

  /** Fresh run with a config patch (on top of any setNextRunConfig patch). Does not emit 'retry'. */
  newRun(patch?: Partial<GameConfig>, autoStart = true): void {
    const seed = patch?.seed ?? this.layerSeed() ?? (this.params.seedGiven ? this.params.seed : randomSeed());
    this.state = createGame(this.configFor(seed, patch));
    this.menuSeed = seed;
    this.resetForNewState();
    if (autoStart) this.start();
  }

  /** Resume path: adopt a deserialized state. Resets loop and UI, calls onRestart, emits run_start{resumed:true}. */
  replaceState(s: GameState): void {
    this.state = s;
    this.menuSeed = s.seed;
    this.resetForNewState();
    this.recordOk = false; // the log cannot rebuild a run that started in another session
    this.firstShotSeen = true; // a resumed run already fired; first_shot measures fresh runs only
    // an endless continuation already had its run_end (the victory): its fall must not pay out again after a resume
    if (s.phase === 'won' || s.phase === 'lost' || s.endless) this.runEnded = true;
    if (s.phase !== 'menu') this.noteRunStart(true);
  }

  private resetForNewState(): void {
    this.playback = null;
    this.log = [];
    this.recordOk = true;
    this.bot = this.params.autoplay ? createBot() : null;
    this.pending = [];
    this.resetRunFlags();
    this.loop.reset();
    this.loop.paused = false;
    Object.assign(this.ui, { hoverPad: null, selectedPad: null, armed: null, targeting: null, branchPrompt: false, fortOpen: false });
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
