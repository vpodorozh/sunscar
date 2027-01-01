// SUNSCAR simulation types — the contract between sim and presentation (PLAN §2).
import type { GameEvent } from './events';

export type { GameEvent };

export type TurretType = 'pulse' | 'mortar' | 'arc' | 'lance' | 'flak' | 'stasis';
export type Branch = 'A' | 'B';
export type EnemyType =
  | 'scuttler' | 'raider' | 'shieldbearer' | 'crawler' | 'flitwing' | 'gunship' | 'walker' | 'leviathan';
export type LaneId = 'A' | 'B' | 'N' | 'S';
export type TargetMode = 'first' | 'last' | 'strongest' | 'weakest' | 'closest';
export type Phase = 'menu' | 'countdown' | 'playing' | 'won' | 'lost'; // pause is a loop concern

export interface Vec2 { x: number; z: number }

export interface TurretLevelStats {
  cost: number; // cost to reach this level from the previous one
  damage: number; rate: number; range: number; minRange?: number;
  splash?: number; knockback?: number; stun?: number;
  armorPierce?: number; shieldMult?: number; airMult?: number;
  chains?: number; chainFalloff?: number;
  slow?: number; resonance?: boolean; cryoPulse?: { interval: number; stun: number; bossStun: number };
  spinUp?: number; ramp?: { perHit: number; max: number }; pierceLine?: boolean;
  bomblets?: { count: number; scatter: number }; salvo?: number;
  overload?: { pct: number; cap: number; radius: number };
}

export interface TurretDef {
  type: TurretType; hotkey: number; canHitAir: boolean; canHitGround: boolean; airFirst: boolean;
  defaultMode: TargetMode; delivery: 'hitscan' | 'lob' | 'homing' | 'chain' | 'beam' | 'aura';
  levels: [TurretLevelStats, TurretLevelStats, TurretLevelStats];
  branches: { A: TurretLevelStats; B: TurretLevelStats };
  branchNames: { A: string; B: string };
  name: string;
}

export interface EnemyDef {
  type: EnemyType; hp: number; shield: number; armor: number; speed: number;
  mass: number; // Infinity = knockback immune
  bounty: number; leak: number; flying: boolean; boss: boolean; radius: number;
}

export interface WaveGroup {
  type: EnemyType; count: number; interval: number; delay: number;
  lanes: LaneId[]; // spawn i uses lanes[i % lanes.length]
  hpScale?: number; // 1.6 for the elder
  /** Spawn this far along the lane instead of at its start (first-run opening only; absent = 0). */
  startDist?: Partial<Record<LaneId, number>>;
}
export interface WaveDef { groups: WaveGroup[]; storm: boolean }

export interface Pad { id: number; x: number; z: number; turretId: number | null }

export interface ActiveSpawner {
  wave: number; group: WaveGroup; spawned: number; timer: number;
}

export interface Enemy {
  id: number; type: EnemyType; wave: number; lane: LaneId;
  dist: number; offset: number; x: number; z: number; // x,z derived each step
  hp: number; maxHp: number; shield: number; maxShield: number;
  slow: number; stunT: number; resonance: boolean; sinceHit: number;
  burrowed: boolean; cycleT: number; // boss only
  lastHitBy: number; // turret id, -1 = player
  // kill bookkeeping, set by the killing blow, consumed in the deaths phase
  killSrc: string; overkill: boolean; overloadMark: boolean;
}

export interface Turret {
  id: number; padId: number; type: TurretType; level: 1 | 2 | 3 | 4; branch: Branch | null;
  mode: TargetMode; cooldown: number; stunT: number; spent: number;
  targetId: number; rampHits: number; spin: number; idleT: number; pulseT: number; aim: number; // aim = yaw for views (atan2(dx, dz))
  rampTarget: number; // target of the previous shot (Prism ramp)
  x: number; z: number;
}

export interface Projectile {
  id: number; kind: 'mortar' | 'bomblet' | 'flak' | 'missile' | 'cannon';
  ownerId: number; x: number; z: number; tx: number; tz: number; targetId: number;
  t: number; flightTime: number; speed: number; stats: TurretLevelStats;
  ox: number; oz: number; // launch point, for views
}

export interface Abilities {
  cannon: { level: 1 | 2 | 3; cd: number };
  orbital: { cd: number; pending: { x: number; z: number; t: number } | null };
  overcharge: { cd: number; activeT: number };
}

export interface GameStats {
  kills: number; leaks: number; spawned: number; damageDealt: number; earned: number;
  /** Sum of early-call bonuses paid this run (score input, PHASE1 §A.2). */
  earlyBonus: number;
  /** Number of waves whose last enemy died or leaked (waveClear events). */
  wavesCleared: number;
}

export interface GameState {
  seed: number; rngState: number; time: number; tick: number; phase: Phase; endless: boolean;
  money: number; coreHp: number; wave: number; // wave = last wave started (0 before the first)
  countdown: number; // seconds until the next wave starts; <0 = no timer running
  spawners: ActiveSpawner[]; waveRemaining: Record<number, number>; storm: boolean;
  enemies: Enemy[]; turrets: Turret[]; projectiles: Projectile[]; pads: Pad[];
  abilities: Abilities;
  combo: { count: number; timer: number; best: number };
  stats: GameStats;
  nextId: number; events: GameEvent[]; config: GameConfig;
  gameOverEmitted: boolean;
}

export interface GameConfig {
  seed: number; startWave?: number; startMoney?: number; god?: boolean;
  /** First-run opening preset (P1-B fills `sim/data/opening.ts`); absent = today's game. */
  opening?: 'firstRun';
}

export type FailReason = 'phase' | 'money' | 'occupied' | 'empty' | 'maxLevel' | 'needBranch' | 'cooldown' | 'invalid';
export type Result = { ok: true } | { ok: false; reason: FailReason };

export interface Snapshot {
  phase: Phase; paused: boolean; speed: number; seed: number; time: number; tick: number;
  wave: number; countdown: number; storm: boolean; endless: boolean;
  money: number; coreHp: number; enemiesAlive: number;
  /** computeScore(s).score (P1-A). */
  score: number;
  stats: GameStats;
  combo: { count: number; best: number };
  turrets: { id: number; padId: number; type: TurretType; level: number; branch: Branch | null; mode: TargetMode; stunned: boolean }[];
  pads: { id: number; x: number; z: number; turretId: number | null }[];
  abilities: { cannon: { level: number; cd: number }; orbital: { cd: number }; overcharge: { cd: number; active: boolean } };
}
