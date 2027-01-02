// Verified replays (roadmap 4.3, PHASE4 §P4-C). Pure: a replay is the run's config (a validated whitelist of
// GameConfig fields), the command log (tick + command) and the sharer's claim { tick, score, rngState }. Re-running
// the log from createGame(config) reproduces the run exactly on the same engine; a cross-engine difference in the
// last bit of a Math call shows up as a mismatch, which the app reports as UNVERIFIED, never as "fake".
//
// Playback rule (shared by the headless verifier and Game playback): at each step, apply every command whose tick
// equals state.tick, then step. `step` does not advance the tick in menu / won / lost, so `start` and
// `continueEndless` apply at an unchanged tick; a log whose next command can never come due is "stalled".
import { BOON_IDS } from './data/boons';
import { FORT_TRACKS, type FortTrack } from './data/fortress';
import { OP_RULE_IDS, type OpRuleId } from './data/operations';
import { FIXED_DT } from './constants';
import * as cmd from './commands';
import { MUTATOR_IDS, PERK_IDS, isDifficultyId, isLengthId, isMapId, isMissionId, isMutatorId, isPerkId } from './ids';
import { missionConfig } from './mission';
import { isMapRegistered } from './map';
import { computeScore } from './score';
import { createGame } from './state';
import { step } from './step';
import type { Branch, GameConfig, GameState, Result, TargetMode, TurretType } from './types';

/** Bump whenever balance or sim behaviour changes: older replays then show UNVERIFIED · OLDER VERSION. */
export const SIM_VERSION = 1;

/** Fire / orbital targets are quantised to this step (world units) before the sim sees them, live and in replay. */
export const XZ_QUANTUM = 0.25;
/** Quantised coordinates are int16 (±8191.75 u, far beyond any map's bounds). */
const Q_MIN = -32768;
const Q_MAX = 32767;

// Bounds for untrusted replays (decoded from a link).
/** Longest run a replay may claim: two hours of sim time. */
export const MAX_TICKS = 60 * 60 * 120;
export const MAX_COMMANDS = 20_000;
export const MAX_ENTITY_ID = 1_000_000;
const MAX_SCORE = 2_000_000_000;

/** Append-only code tables (part of the replay link format). */
export const TURRET_CODES: readonly TurretType[] = ['pulse', 'mortar', 'arc', 'lance', 'flak', 'stasis', 'rail', 'mine'];
export const MODE_CODES: readonly TargetMode[] = ['first', 'last', 'strongest', 'weakest', 'closest'];
export const BOON_CODES: readonly string[] = BOON_IDS;
/** Fortress card codes of `fortify` (FORTRESS §4.5): APPEND-ONLY. */
export const FORT_TRACK_CODES: readonly FortTrack[] = FORT_TRACKS;

/** A recorded player command. Coordinates are quantised integers (world = q × XZ_QUANTUM). */
export type Command =
  | { c: 'start' }
  | { c: 'placeTurret'; pad: number; type: TurretType }
  | { c: 'upgradeTurret'; id: number }
  | { c: 'chooseBranch'; id: number; b: Branch }
  | { c: 'sellTurret'; id: number }
  | { c: 'setTargetMode'; id: number; mode: TargetMode }
  | { c: 'cycleTargetMode'; id: number }
  | { c: 'callNextWave' }
  | { c: 'upgradeCannon' }
  | { c: 'fireCannon'; x: number; z: number }
  | { c: 'castOrbital'; x: number; z: number }
  | { c: 'castOvercharge' }
  | { c: 'chooseBoon'; id: string }
  | { c: 'continueEndless' }
  /** MAPS2 map mechanic action (Nightbloom gate = 0); id 0–15 (opcode 14). */
  | { c: 'mapAction'; id: number }
  // fort: Fortress Works (FORTRESS §4.5)
  | { c: 'forge' }
  | { c: 'fortify'; track: FortTrack }
  | { c: 'fireFlash' };

export type CommandName = Command['c'];
/** Opcode order is part of the link format: APPEND-ONLY. */
export const COMMAND_CODES: readonly CommandName[] = [
  'start', 'placeTurret', 'upgradeTurret', 'chooseBranch', 'sellTurret', 'setTargetMode', 'cycleTargetMode',
  'callNextWave', 'upgradeCannon', 'fireCannon', 'castOrbital', 'castOvercharge', 'chooseBoon', 'continueEndless',
  'mapAction', // MAPS2
  'forge', 'fortify', 'fireFlash', // fort: appended (FORTRESS §4.5)
];

export interface LoggedCommand { tick: number; cmd: Command }

/** GameConfig fields a replay carries (everything else, e.g. startWave / god, makes a run unrecordable). */
export const REPLAY_CONFIG_KEYS = ['seed', 'map', 'length', 'difficulty', 'mutators', 'perks', 'opening', 'daily', 'mapSeed', 'operation', 'rule', 'mission'] as const;
export type ReplayConfig = Pick<GameConfig, (typeof REPLAY_CONFIG_KEYS)[number]>;

export interface ReplayClaim { tick: number; score: number; rngState: number }

export interface Replay {
  simVersion: number;
  config: ReplayConfig;
  log: LoggedCommand[];
  claim: ReplayClaim;
}

export function quantize(v: number): number {
  const q = Math.round(v / XZ_QUANTUM);
  return q < Q_MIN ? Q_MIN : q > Q_MAX ? Q_MAX : q | 0; // | 0: never -0 (the link cannot carry it; atan2 could see it)
}

export const dequantize = (q: number): number => q * XZ_QUANTUM;

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** True when every config key is on the whitelist (a run with startWave / startMoney / god is not recordable). */
export function isRecordableConfig(c: GameConfig): boolean {
  for (const k of Object.keys(c)) if (!(REPLAY_CONFIG_KEYS as readonly string[]).includes(k) && c[k as keyof GameConfig] !== undefined) return false;
  return validateConfig(c) !== null;
}

/** Strict copy of the whitelisted fields, or null when any value is out of range. */
export function validateConfig(v: unknown): ReplayConfig | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  if (!isInt(o.seed, -0x80000000, 0x7fffffff)) return null;
  const c: ReplayConfig = { seed: o.seed };
  if (o.map !== undefined) { if (!isMapId(o.map) || !isMapRegistered(o.map)) return null; c.map = o.map; }
  if (o.length !== undefined) { if (!isLengthId(o.length)) return null; c.length = o.length; }
  if (o.difficulty !== undefined) { if (!isDifficultyId(o.difficulty)) return null; c.difficulty = o.difficulty; }
  if (o.mutators !== undefined) {
    if (!Array.isArray(o.mutators) || o.mutators.length > MUTATOR_IDS.length || !o.mutators.every(isMutatorId)) return null;
    c.mutators = [...o.mutators];
  }
  if (o.perks !== undefined) {
    if (!Array.isArray(o.perks) || o.perks.length > PERK_IDS.length || !o.perks.every(isPerkId)) return null;
    c.perks = [...o.perks];
  }
  if (o.opening !== undefined) { if (o.opening !== 'firstRun') return null; c.opening = 'firstRun'; }
  if (o.daily !== undefined) { if (!isInt(o.daily, 0, 100_000)) return null; c.daily = o.daily; }
  // P4-F: the generator seed of a 'gen' map; on any other map the field means nothing and is dropped
  if (o.mapSeed !== undefined) { if (!isInt(o.mapSeed, 0, 0xffffffff)) return null; if (c.map === 'gen') c.mapSeed = o.mapSeed; }
  // Weekly Operation (P4-D): week index since 2026-W53 and its rule. Shape only here; app/replayCode.checkOperation
  // binds them to the date-seeded operation of that week.
  if (o.operation !== undefined) { if (!isInt(o.operation, 0, 100_000)) return null; c.operation = o.operation; }
  if (o.rule !== undefined) { if (typeof o.rule !== 'string' || !(OP_RULE_IDS as readonly string[]).includes(o.rule)) return null; c.rule = o.rule as OpRuleId; }
  // mission: CAMPAIGN §4.5 — the whole config must BE missionConfig(mission): its seed, map, length, difficulty and
  // mutators, and no perks, opening, daily, operation, rule or mapSeed. A forged mix is rejected.
  if (o.mission !== undefined) {
    if (!isMissionId(o.mission) || o.mapSeed !== undefined) return null;
    c.mission = o.mission;
    if (!sameConfig(c, missionConfig(o.mission))) return null;
  }
  return c;
}

/** Whitelisted configs equal field by field (mutators in order). */
function sameConfig(a: ReplayConfig, b: GameConfig): boolean {
  for (const k of REPLAY_CONFIG_KEYS) {
    const x = a[k];
    const y = b[k];
    if (Array.isArray(x) || Array.isArray(y)) {
      if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length || x.some((v, i) => v !== y[i])) return false;
    } else if (x !== y) return false;
  }
  return true;
}

/** The whitelisted config of a run (drops undefined keys). */
export function replayConfigOf(c: GameConfig): ReplayConfig {
  const out: Record<string, unknown> = {};
  for (const k of REPLAY_CONFIG_KEYS) if (c[k] !== undefined) out[k] = Array.isArray(c[k]) ? [...(c[k] as unknown[])] : c[k];
  if (c.map !== 'gen') delete out.mapSeed;
  return out as unknown as ReplayConfig;
}

/** Validate one command's shape and ranges (untrusted input). */
export function validateCommand(v: unknown): Command | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const id = () => isInt(o.id, 0, MAX_ENTITY_ID);
  const xz = () => isInt(o.x, Q_MIN, Q_MAX) && isInt(o.z, Q_MIN, Q_MAX);
  switch (o.c) {
    case 'start': case 'callNextWave': case 'upgradeCannon': case 'castOvercharge': case 'continueEndless':
    case 'forge': case 'fireFlash':
      return { c: o.c };
    case 'fortify':
      return typeof o.track === 'string' && (FORT_TRACK_CODES as readonly string[]).includes(o.track) ? { c: 'fortify', track: o.track as FortTrack } : null;
    case 'placeTurret':
      return isInt(o.pad, 0, 255) && typeof o.type === 'string' && (TURRET_CODES as readonly string[]).includes(o.type)
        ? { c: 'placeTurret', pad: o.pad, type: o.type as TurretType } : null;
    case 'upgradeTurret': case 'sellTurret': case 'cycleTargetMode':
      return id() ? { c: o.c, id: o.id as number } : null;
    case 'chooseBranch':
      return id() && (o.b === 'A' || o.b === 'B') ? { c: 'chooseBranch', id: o.id as number, b: o.b } : null;
    case 'setTargetMode':
      return id() && typeof o.mode === 'string' && (MODE_CODES as readonly string[]).includes(o.mode)
        ? { c: 'setTargetMode', id: o.id as number, mode: o.mode as TargetMode } : null;
    case 'fireCannon': case 'castOrbital':
      return xz() ? { c: o.c, x: o.x as number, z: o.z as number } : null;
    case 'chooseBoon':
      return typeof o.id === 'string' && BOON_CODES.includes(o.id) ? { c: 'chooseBoon', id: o.id } : null;
    case 'mapAction':
      return isInt(o.id, 0, 15) ? { c: 'mapAction', id: o.id } : null;
    default:
      return null;
  }
}

/** Full structural validation of an untrusted replay; returns a clean copy or null. */
export function validateReplay(v: unknown): Replay | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  if (!isInt(o.simVersion, 0, 65535)) return null;
  const config = validateConfig(o.config);
  if (!config) return null;
  const cl = o.claim as Record<string, unknown> | null;
  if (typeof cl !== 'object' || cl === null) return null;
  if (!isInt(cl.tick, 0, MAX_TICKS) || !isInt(cl.score, 0, MAX_SCORE) || !isInt(cl.rngState, -0x80000000, 0x7fffffff)) return null;
  if (!Array.isArray(o.log) || o.log.length > MAX_COMMANDS) return null;
  const log: LoggedCommand[] = [];
  let prev = 0;
  for (const e of o.log as unknown[]) {
    if (typeof e !== 'object' || e === null) return null;
    const { tick, cmd: c } = e as Record<string, unknown>;
    if (!isInt(tick, prev, cl.tick)) return null; // ordered, never past the claim
    const command = validateCommand(c);
    if (!command) return null;
    log.push({ tick, cmd: command });
    prev = tick;
  }
  return { simVersion: o.simVersion, config, log, claim: { tick: cl.tick, score: cl.score, rngState: cl.rngState } };
}

/** Apply one recorded command to the sim (coordinates dequantised). */
export function applyCommand(s: GameState, c: Command): Result {
  switch (c.c) {
    case 'start': return cmd.startGame(s);
    case 'placeTurret': return cmd.placeTurret(s, c.pad, c.type);
    case 'upgradeTurret': return cmd.upgradeTurret(s, c.id);
    case 'chooseBranch': return cmd.chooseBranch(s, c.id, c.b);
    case 'sellTurret': return cmd.sellTurret(s, c.id);
    case 'setTargetMode': return cmd.setTargetMode(s, c.id, c.mode);
    case 'cycleTargetMode': return cmd.cycleTargetMode(s, c.id);
    case 'callNextWave': return cmd.callNextWave(s);
    case 'upgradeCannon': return cmd.upgradeCannon(s);
    case 'fireCannon': return cmd.fireCannon(s, dequantize(c.x), dequantize(c.z));
    case 'castOrbital': return cmd.castOrbital(s, dequantize(c.x), dequantize(c.z));
    case 'castOvercharge': return cmd.castOvercharge(s);
    case 'chooseBoon': return cmd.chooseBoon(s, c.id);
    case 'continueEndless': return cmd.continueEndless(s);
    case 'mapAction': return cmd.mapAction(s, c.id);
    case 'forge': return cmd.forge(s);
    case 'fortify': return cmd.fortify(s, c.track);
    case 'fireFlash': return cmd.fireFlash(s);
  }
}

/** Live recorder: quantises coordinates, applies, logs on success. Used by the bot hook and tests. */
export class Recorder {
  readonly log: LoggedCommand[] = [];
  exec(s: GameState, c: Command): Result {
    const tick = s.tick;
    const r = applyCommand(s, c);
    if (r.ok) this.log.push({ tick, cmd: c });
    return r;
  }
}

/** Cursor over a replay's log while it plays. */
export interface Playback { replay: Replay; next: number; failed: number }

export function startPlayback(replay: Replay): { state: GameState; pb: Playback } {
  return { state: createGame({ ...replay.config }), pb: { replay, next: 0, failed: 0 } };
}

const active = (s: GameState) => s.phase === 'countdown' || s.phase === 'playing';

/** Log exhausted and the claim tick reached: playback holds here. */
export function playbackDone(s: GameState, pb: Playback): boolean {
  return pb.next >= pb.replay.log.length && s.tick >= pb.replay.claim.tick;
}

/**
 * One playback step: apply the commands due now, then step the sim unless the replay is done. Returns 'done' once the
 * replay holds, 'stalled' when the log can no longer come due (non-advancing phase, or a command tick in the past).
 */
export function playbackStep(s: GameState, pb: Playback, dt = FIXED_DT): 'ok' | 'done' | 'stalled' {
  const log = pb.replay.log;
  while (pb.next < log.length && log[pb.next]!.tick === s.tick) {
    if (!applyCommand(s, log[pb.next]!.cmd).ok) pb.failed++;
    pb.next++;
  }
  if (playbackDone(s, pb)) return 'done';
  if (pb.next < log.length && log[pb.next]!.tick < s.tick) return 'stalled';
  if (!active(s)) return 'stalled'; // tick frozen (menu / won / lost) while the log or the claim still lies ahead
  step(s, dt);
  return 'ok';
}

export type VerifyStatus = 'verified' | 'mismatch' | 'older' | 'newer' | 'invalid';

export interface VerifyResult {
  status: VerifyStatus;
  /** Re-simulated outcome (absent for 'invalid' / version mismatches). */
  score?: number;
  grade?: string;
  wave?: number;
  won?: boolean;
  tick?: number;
  rngState?: number;
  /** Recorded commands the re-simulation rejected (a sign of divergence). */
  failed?: number;
}

/** Headless re-simulation at full speed. `state` of the last run is exposed for tests via runReplay. */
export function runReplay(replay: Replay): { state: GameState; end: 'done' | 'stalled'; failed: number } {
  const { state, pb } = startPlayback(replay);
  let end: 'done' | 'stalled' = 'stalled';
  // every iteration either consumes commands or advances the tick, so this bound cannot be hit by a valid replay
  const budget = replay.claim.tick + replay.log.length + 2;
  for (let i = 0; i <= budget; i++) {
    const r = playbackStep(state, pb);
    state.events.length = 0;
    if (r !== 'ok') { end = r; break; }
  }
  return { state, end, failed: pb.failed };
}

/** Verify a claim by re-simulating. Untrusted input is validated first. */
export function verifyReplay(input: unknown): VerifyResult {
  const replay = validateReplay(input);
  if (!replay) return { status: 'invalid' };
  if (replay.simVersion < SIM_VERSION) return { status: 'older' };
  if (replay.simVersion > SIM_VERSION) return { status: 'newer' };
  const { state, end, failed } = runReplay(replay);
  const { score, grade } = computeScore(state);
  const out: VerifyResult = {
    status: 'mismatch', score, grade, wave: state.wave, won: state.phase === 'won' || state.endless, tick: state.tick, rngState: state.rngState, failed,
  };
  if (end === 'done' && failed === 0 && state.tick === replay.claim.tick && score === replay.claim.score && state.rngState === replay.claim.rngState) {
    out.status = 'verified';
  }
  return out;
}

/** The claim for a state (taken by the sharer when the run ends). */
export function claimOf(s: GameState): ReplayClaim {
  return { tick: s.tick, score: computeScore(s).score, rngState: s.rngState };
}
