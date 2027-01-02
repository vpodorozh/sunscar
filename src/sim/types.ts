// SUNSCAR simulation types — the contract between sim and presentation (PLAN §2).
import type { GoalDef } from './data/missions';
import type { OpRuleId } from './data/operations';
import type { GameEvent } from './events';
import type { DifficultyId, LengthId, MapId, MissionId, MutatorId, PerkId } from './ids';

export type { GameEvent };
export type { DifficultyId, LengthId, MapId, MissionId, MutatorId, PerkId };

/**
 * Turret ids. 'rail' | 'mine' are reserved for phase 3 (P3-0, OVERVIEW C-7): their defs exist with
 * `available: false` until P3-B flips them. Registry: sim/data/turrets (defs), sim/kinds/turrets (behaviour).
 */
export type TurretType = 'pulse' | 'mortar' | 'arc' | 'lance' | 'flak' | 'stasis' | 'rail' | 'mine';
export type Branch = 'A' | 'B';
/**
 * Enemy ids. 'splitter' | 'jammer' | 'burrower' | 'bulwark' (P3-C) and 'colossus' (Sand Colossus boss, P3-E) are
 * reserved stubs with `available: false`. Registry: sim/data/enemies (defs), sim/kinds/enemies (hooks), sim/bosses.
 */
export type EnemyType =
  | 'scuttler' | 'raider' | 'shieldbearer' | 'crawler' | 'flitwing' | 'gunship' | 'walker' | 'leviathan'
  | 'splitter' | 'jammer' | 'burrower' | 'bulwark' | 'colossus';
/** Projectile kinds; 'rail' (Shockline burning strip) and 'mine' are reserved for P3-B. Registry: sim/kinds/projectiles. */
export type ProjectileKind = 'mortar' | 'bomblet' | 'flak' | 'missile' | 'cannon' | 'rail' | 'mine';
/** Bot knowledge of a turret (P3-0 bot split): the auto-planner mixes roles when a map has no hand-written botPlan. */
export type BotRole = 'dps' | 'splash' | 'air' | 'control' | 'line' | 'area';
export type LaneId = 'A' | 'B' | 'N' | 'S';
export type TargetMode = 'first' | 'last' | 'strongest' | 'weakest' | 'closest';
export type Phase = 'menu' | 'countdown' | 'playing' | 'won' | 'lost'; // pause is a loop concern

export interface Vec2 { x: number; z: number }

/** A battlefield as data (PHASE2 §A.2). Registered in sim/data/maps/index.ts; resolved with mapOf(s) (sim/map.ts). */
export interface MapDef {
  id: MapId; name: string;
  /** Generator seed (P4-F): set only on generated maps (id 'gen'); with the id it keys the compiled-map cache. */
  seed?: number;
  /** Lane polylines, spawn end first, gate end last. */
  lanes: Partial<Record<LaneId, Vec2[]>>;
  groundLanes: LaneId[]; airLanes: LaneId[]; laneWidth: number;
  pads: Vec2[];
  /** Gate position per fortress entrance (scar: one). gates[0] is the turret/opening aim point. */
  gates: Vec2[]; core: Vec2;
  /** Fortress footprint (terrain flattening, prop exclusion); yaw 0 = The Scar's orientation (gate facing -x). */
  fortress: { min: Vec2; max: Vec2; yaw: number };
  cannonMuzzle: { x: number; y: number; z: number };
  /** Playable rectangle: cannon / orbital target clamp; camera pan clamp = bounds inset by CAMERA_PAN_INSET. */
  bounds: { min: Vec2; max: Vec2 };
  /** Ground outline that the default camera framing keeps on screen; its bbox is the camera's play box. */
  cameraHull: [number, number][];
  /** Render palette / props / sky variant id. */
  look: 'scar' | 'glass' | 'maw' | 'gen' | 'oasis' | 'wadi' | 'bloom' | 'salt' | 'springs' | 'canyon'; // CAMPAIGN §3.4
  /** Seed for decorative prop scatter (render only; never read by the sim). */
  terrainSeed: number;
  /** Wave table id (only 'scar' exists in phase 2; sim/waves.ts resolves it). */
  waves: 'scar' | 'glasspan' | 'twinmaw' | 'uncharted' | 'mirage' | 'wadi' | 'nightbloom' | 'mirror' | 'terraces' | 'veinfall';
  storm: 'table' | 'alternate';
  /** First-run opening: free turrets [padId, type]. */
  opening: [number, TurretType][];
  /**
   * Greedy bot build order [padId, type]; covers every pad once. Optional (P3-0): absent or empty, the bot derives a
   * plan from lane coverage × turret botRole (sim/bot/build.ts autoPlan).
   */
  botPlan?: [number, TurretType][];
  /** MAPS2 §1: the map's one mechanic as data (absent = none; GameState.mech stays absent too). */
  mechanic?: MechanicDef;
}

/** MAPS2 §1.1: a map mechanic (sim/mechanics). */
export type MechanicDef =
  | { kind: 'grove'; pads: number[]; maxStage: number; dmgPerStage: number; rangePerStage: number;
      fords: { lane: LaneId; from: number; to: number }[]; fordSlow: number }
  | { kind: 'flood'; lane: LaneId; to: LaneId; fork: number; bedTo: number; lowPads: number[];
      waves: number[]; endlessEvery: number; delay: number; bossDelay: number; warn: number; surge: number; hold: number; drain: number;
      sweepFrac: number; sweepStun: number; sweepSpread: number; wade: number }
  | { kind: 'gates'; fork: number; rejoin: number; branches: [LaneId, LaneId]; padBranch: number[];
      cooldown: number; chargeTime: number; drainTime: number; maxBonus: number }
  // ---- CAMPAIGN §3 (P0 contract; filled by package C: beam, vents · package D: veins) ----
  /** Mirror Flats sun beam (§3.1): four lane zones, `zonePads[i]` = pads dazzled while zone i is lit. */
  | { kind: 'beam'; zones: { lane: LaneId; from: number; to: number }[]; zonePads: number[][];
      travel: number; burn: number; burnFrac: number; bossFrac: number; shieldMult: number; glare: number }
  /** Emerald Terraces pressure vents (§3.2). */
  | { kind: 'vents'; vents: Vec2[]; feed: number; need: number; radius: number; frac: number; stun: number; back: number;
      bossFrac: number; bossStun: number; cd: number; decay: number }
  /** Veinfall vein pads (§3.3): `pads` are pad ids; each holds `reserve` bonus Solite. */
  | { kind: 'veins'; pads: number[]; reserve: number; bonus: number };

/** Fields the core reads directly (core files never import sim/mechanics). */
export interface MechCore {
  /** Ground enemies whose lane distance crosses `d` this step move to lane `to` (null = no rerouting). */
  fork?: { d: number; to: LaneId | null };
  /** Per-pad multipliers on turret damage / range (absent = 1). Rebuilt by the mechanic, never mutated by the core. */
  padDmg?: number[]; padRange?: number[];
}
export type MechState = MechCore & (
  | { kind: 'grove'; stage: number[]; owner: number[]; cleared: number }
  | { kind: 'flood'; phase: 0 | 1 | 2 | 3 | 4; t: number; next: number; front: number; wave: number; swept: number; floodKills: number; floods: number;
      /** Pads already submerged by the running flood (index into lowPads order; 1 = under). */
      under: number[] }
  | { kind: 'gates'; open: 0 | 1; cd: number; charge: [number, number]; toggles: number }
  // ---- CAMPAIGN §3 ----
  /** `t > 0`: the mirrors are turning, the beam is off. */
  | { kind: 'beam'; zone: 0 | 1 | 2 | 3; t: number; moves: number; burned: number }
  /** Per vent (MechanicDef.vents order): pressure, cooldown, seconds since the last feed. */
  | { kind: 'vents'; p: number[]; cd: number[]; idle: number[]; eruptions: number; hit: number }
  /** Bonus Solite left per vein pad (MechanicDef.pads order). */
  | { kind: 'veins'; left: number[]; paid: number });

/**
 * Every rule number that length / difficulty / mutators / perks (and phase-3 boons) may change (OVERVIEW C-6).
 * Plain data, stored in GameState.mods, built once by buildMods(config) in sim/mods.ts. Hook sites read it (grep
 * `// mods:`); identity values reproduce the phase-1 game exactly.
 */
export interface RunMods {
  finalWave: number;
  enemyHpMult: number;
  /** Extra HP multiplier for boss enemies (P3-F: Skirmish length). */
  bossHpMult: number;
  /** Spawner count = max(1, round(count × m)). */
  enemyCountMult: number;
  /** Added to armor of ground, non-boss enemies. */
  enemyArmorAdd: number;
  /** Kill bounty = round(base × m), combo bonus computed from that. */
  bountyMult: number;
  startCore: number;
  startMoneyMult: number;
  earlyCallMult: number;
  nextWaveTimerMult: number;
  stormAlways: boolean;
  /** Read by transformWave (sim/mutators.ts). */
  extraBoss: boolean;
  /** Read by transformWave (sim/mutators.ts). */
  airRaid: boolean;
  /** Max live turrets; null = unlimited. placeTurret fails with 'limit'. */
  padLimit: number | null;
  /** false: fireCannon / upgradeCannon fail with 'disabled'. */
  cannonEnabled: boolean;
  overchargePermanent: boolean;
  /** Cannon + orbital + overcharge cooldowns. */
  abilityCdMult: number;
  sellRefund: number;
  cannonCdMult: number; orbitalRadiusMult: number; orbitalCdMult: number; overchargeDurMult: number;
  turretRangeMult: number; upgradeCostMult: number; buildCostMult: number;
  scoreMult: number;
  // ---- P3-D Gauntlet boons (identity in mods.ts; builder applyBoon in sim/boons.ts; data sim/data/boons.ts) ----
  /** Picked boon stacks by BoonId (replaced, never mutated in place, so snapshot copies stay stable). */
  boons: Record<string, number>;
  /** All turret-sourced damage. */
  turretDmgMult: number;
  /** Per turret type damage (absent = 1). Replaced, never mutated in place. */
  typeDmgMult: Partial<Record<TurretType, number>>;
  /** Turret fire rate. */
  fireRateMult: number;
  /** Extra shots per fire, per turret type (Twin Tubes: mortar 1). Replaced, never mutated in place. */
  echoShots: Partial<Record<TurretType, number>>;
  cannonDmgMult: number;
  /** Chain-lightning jumps from each Bastion Cannon detonation (0 = off). */
  cannonChain: number;
  orbitalDmgMult: number;
  /** Overcharge does not run down while the wave it was cast in is still alive. */
  overchargeWave: boolean;
  /** Extra kill-bounty multiplier while a storm is active. */
  stormBountyMult: number;
  /** Sold turrets explode (stacks scale the blast; 0 = off). */
  sellBlast: number;
  /** Wave-clear bonus = round(base × m). */
  clearBonusMult: number;
}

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
  // ---- reserved for P3-B (Rail Driver / Mine Layer). P3-B may reshape THIS block only (no other types.ts edit). ----
  /** Rail: enemies pierced per shot (absent = all on the line). */
  pierce?: number;
  /** Rail Shockline: burning strip left along the shot line. */
  strip?: { dps: number; duration: number; width: number };
  /** Mine Layer: seeding and detonation. */
  mines?: { cap: number; trigger: number; idleDelay: number; seedInterval: number; chainRadius: number; chainBonus: number };
  /** Mine Layer Tremor Charge: detonations force a burrowed boss within this radius to surface (BossBehavior.forceSurface). */
  tremorRadius?: number;
}

export interface TurretDef {
  type: TurretType;
  /** false = reserved stub: not buildable (placeTurret 'invalid'), not in TURRET_TYPES, build bar, bot or feats. */
  available: boolean;
  botRole: BotRole;
  hotkey: number; canHitAir: boolean; canHitGround: boolean; airFirst: boolean;
  defaultMode: TargetMode; delivery: 'hitscan' | 'lob' | 'homing' | 'chain' | 'beam' | 'aura' | 'line' | 'seed';
  levels: [TurretLevelStats, TurretLevelStats, TurretLevelStats];
  branches: { A: TurretLevelStats; B: TurretLevelStats };
  branchNames: { A: string; B: string };
  /** Extra one-line branch copy for the turret panel (data-driven; phase-3 turrets). */
  branchBlurb?: { A: string; B: string };
  name: string;
}

export interface EnemyDef {
  type: EnemyType;
  /** Display name (boss callout, wave preview titles). */
  name: string;
  /** false = reserved stub: never in ENEMY_TYPES, endless weights or wave tables. */
  available: boolean;
  /** Endless generator weight (aggregated by sim/data/enemies in registry order); absent = never rolled. */
  endlessWeight?: number;
  /** Spawns burrowed (Leviathan; P3-C Burrower). `Enemy.burrowed` = untargetable and immune, for any type. */
  spawnBurrowed?: boolean;
  /** Lane speed while burrowed (absent: `speed`). */
  burrowSpeed?: number;
  hp: number; shield: number; armor: number; speed: number;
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
  burrowed: boolean; cycleT: number; // burrowed: untargetable + immune (any type); cycleT: boss / hook timer
  lastHitBy: number; // turret id, -1 = player
  /** Per-kind scratch state (P3-0): plain numbers only, serialised; keys are owned by the entity's kind file. */
  data?: Record<string, number>;
  // kill bookkeeping, set by the killing blow, consumed in the deaths phase
  killSrc: string; overkill: boolean; overloadMark: boolean;
}

export interface Turret {
  id: number; padId: number; type: TurretType; level: 1 | 2 | 3 | 4; branch: Branch | null;
  mode: TargetMode; cooldown: number; stunT: number; spent: number;
  targetId: number; rampHits: number; spin: number; idleT: number; pulseT: number; aim: number; // aim = yaw for views (atan2(dx, dz))
  rampTarget: number; // target of the previous shot (Prism ramp)
  x: number; z: number;
  /** Per-kind scratch state (P3-0): plain numbers only, serialised; keys are owned by the turret's kind file. */
  data?: Record<string, number>;
}

export interface Projectile {
  id: number; kind: ProjectileKind;
  ownerId: number; x: number; z: number; tx: number; tz: number; targetId: number;
  t: number; flightTime: number; speed: number; stats: TurretLevelStats;
  ox: number; oz: number; // launch point, for views
  /** Per-kind scratch state (P3-0): plain numbers only, serialised; keys are owned by the projectile's kind file. */
  data?: Record<string, number>;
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
  /**
   * Per-wave outcome (roadmap 2.7 share grid), index w-1, worst outcome wins:
   * WAVE_CLEAN 0 · WAVE_LEAKED 1 · WAVE_BOSS 2 (a boss of that wave was killed) · WAVE_FELL 3 (core fell during it).
   * An entry exists from the wave's start; entries before config.startWave are 0.
   */
  waveLog: number[];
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
  /** Run modifiers built from config at createGame (buildMods); serialised with the state. */
  mods: RunMods;
  /** P3-A (`MapDef.storm === 'alternate'`): ground lane the current storm sweeps; absent = whole map (table storms). */
  stormSide?: LaneId;
  /** P3-D Gauntlet boon draft; absent / null = no draft open. Option ids are P3-D's BoonId strings. */
  draft?: { options: string[]; wave: number } | null;
  /** MAPS2: map mechanic state (absent on maps without a mechanic). */
  mech?: MechState;
  /** Fortress Works (FORTRESS §4): absent until the first successful `forge` (runs without it are byte-identical). */
  fort?: FortState;
  /** CAMPAIGN §4.1: mission bookkeeping, present only when config.mission is set (sim/mission.ts). */
  mission?: MissionState;
}

/** CAMPAIGN §4.2: polled by updateMission. Times are s.time values; -1 = not yet. */
export interface MissionState {
  id: MissionId;
  /** Most turrets alive at once. */
  maxLive: number;
  /** s.time when wave 1 started. */
  t0: number;
  /** s.time when the final wave started, if it is a boss wave. */
  bossAt: number;
  /** Seconds from bossAt to the last boss death (and the wave's spawners exhausted). */
  bossT: number;
  /** Seconds from t0 to the win. */
  endT: number;
}

/** CAMPAIGN §4.1: one goal as the HUD / result screen sees it. */
export interface GoalView { k: GoalDef['k']; target: number; value: number; state: 'open' | 'met' | 'lost' }

/** Fortress Works state (docs/tech/FORTRESS.md §4.2). Plain numbers only (serialised). */
export interface FortState {
  oasite: number; forged: number;
  /** Permanent tiers. */
  array: number; battery: number; bastion: number;
  /** Plates held. */
  plating: number;
  /** Green Flash charges held (0 | 1). */
  charge: number;
  /** Seconds until the next flash may be cast. */
  flashCd: number;
  /** Telegraph left; -1 = none pending. */
  flashT: number;
  /** Cooldown per wall gun (length FORT.battery.guns). */
  gunCd: number[];
  /** Flashes cast this run. */
  flashes: number;
}

export interface GameConfig {
  seed: number; startWave?: number; startMoney?: number; god?: boolean;
  /** First-run opening preset (P1-B fills `sim/data/opening.ts`); absent = today's game. */
  opening?: 'firstRun';
  /** Phase 2 (PHASE2 §A.3). Absent = scar / siege / veteran / none / none: today's game byte-for-byte. */
  map?: MapId;
  length?: LengthId;
  difficulty?: DifficultyId;
  mutators?: MutatorId[];
  /** Ignored on Scorched (buildMods). */
  perks?: PerkId[];
  /** Daily Strike day index (informational; the app drops perks for dailies). */
  daily?: number;
  /** Weekly Operation: week index since 2026-W53, and its special rule (sim/data/operations.ts). */
  operation?: number;
  rule?: OpRuleId;
  /** P4-F: generator seed of a `map: 'gen'` run (uint32; absent = the first validated seed). Ignored on other maps. */
  mapSeed?: number;
  /** CAMPAIGN §4.1: a campaign mission (sim/data/missions.ts). The whole config then equals missionConfig(mission). */
  mission?: MissionId;
}

export type FailReason =
  | 'phase' | 'money' | 'occupied' | 'empty' | 'maxLevel' | 'needBranch' | 'cooldown' | 'invalid'
  | 'limit' // RunMods.padLimit reached
  | 'disabled'; // RunMods.cannonEnabled false; CAMPAIGN: turret not in the mission's allow list, Fortress Works off
export type Result = { ok: true } | { ok: false; reason: FailReason };

export interface Snapshot {
  phase: Phase; paused: boolean; speed: number; seed: number; time: number; tick: number;
  wave: number; countdown: number; storm: boolean; endless: boolean;
  money: number; coreHp: number; enemiesAlive: number;
  /** computeScore(s).score (P1-A). */
  score: number;
  stats: GameStats;
  /** Copy of s.mods (P2-A; e2e read e.g. getState().mods.finalWave / startCore / startMoneyMult). */
  mods: RunMods;
  combo: { count: number; best: number };
  turrets: { id: number; padId: number; type: TurretType; level: number; branch: Branch | null; mode: TargetMode; stunned: boolean }[];
  pads: { id: number; x: number; z: number; turretId: number | null }[];
  abilities: { cannon: { level: number; cd: number }; orbital: { cd: number }; overcharge: { cd: number; active: boolean } };
  /** P3-D: open Gauntlet draft (copy of s.draft), null when none. */
  draft: { options: string[]; wave: number } | null;
  /** MAPS2: deep copy of s.mech, null on maps without a mechanic. */
  mech: MechState | null;
  /** Fortress Works (copy of s.fort plus derived numbers), null before the first forge. */
  fort: (FortState & { forgePrice: number; rank: number; platingCap: number }) | null;
  /** CAMPAIGN §4.1: mission goals (goalViews) and stars (missionStars), null outside a mission. */
  mission: { id: MissionId; goals: [GoalView, GoalView]; stars: 0 | 1 | 2 | 3 } | null;
}
