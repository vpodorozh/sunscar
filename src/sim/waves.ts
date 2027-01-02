// Wave scheduler, spawners, clear detection, endless generator.
import { ENEMY_CAP, NEXT_WAVE_TIMER } from './constants';
import { ENEMIES, endlessWeights } from './data/enemies';
import { MISSIONS } from './data/missions';
import { OPENING } from './data/opening';
import { ENDLESS, WAVES, clearBonus, waveTable } from './data/waves';
import { maybeOpenDraft } from './boons';
import { addMoney } from './economy';
import { aliveCount, spawnEnemy } from './enemies';
import { emit } from './events';
import { getMap, mapOf, mapOfConfig } from './map';
import { clamp } from './math';
import { transformWave } from './mutators';
import { WAVE_CLEAN, logWave } from './waveLog';
import { mixSeed, mulberry32 } from './rng';
import type { EnemyType, GameConfig, GameState, LaneId, MapId, WaveDef, WaveGroup } from './types';

export function budget(w: number): number {
  return ENDLESS.baseBudget * Math.pow(ENDLESS.growth, w - WAVES.length); // table length, not the run length
}

const endlessCache = new Map<string, WaveDef>();

/** Lane choices for an endless group: each lane alone, then all together (The Scar: [A], [B], [A, B]). */
function laneOptions(lanes: readonly LaneId[]): LaneId[][] {
  return lanes.length > 1 ? [...lanes.map((l) => [l]), [...lanes]] : [[...lanes]];
}

/**
 * Deterministic per (seed, wave, map); does not consume game-state randomness. Enemy weights come from the registry
 * (available enemies with `endlessWeight`, registry order); lanes from the map (P3-0: The Scar reproduces phase 1).
 */
export function generateEndlessWave(seed: number, w: number, mapId?: MapId, mapSeed?: number): WaveDef {
  const map = getMap(mapId, mapSeed);
  const key = `${seed}:${w}:${map.key}`;
  const cached = endlessCache.get(key);
  if (cached) return cached;
  const r = mulberry32(mixSeed(seed, w));
  const range = (a: number, b: number) => a + (b - a) * r();
  const pick = <T,>(arr: T[]): T => arr[Math.floor(r() * arr.length)]!;
  const entries = endlessWeights();
  const totalW = entries.reduce((a, [, v]) => a + v, 0);
  const groundOpts = laneOptions(map.groundLanes);
  const airOpts = map.airLanes.length ? laneOptions(map.airLanes) : groundOpts;
  const total = budget(w);
  let remaining = total;
  let delay = 0;
  const groups: WaveGroup[] = [];
  let guard = 0;
  while (remaining >= ENDLESS.stopFraction * total && guard++ < 64) {
    let roll = r() * totalW;
    let type: EnemyType = entries[0]![0];
    for (const [t, wt] of entries) {
      roll -= wt;
      if (roll < 0) { type = t; break; }
    }
    const def = ENEMIES[type];
    const share = range(ENDLESS.shareMin, ENDLESS.shareMax) * remaining;
    const count = clamp(Math.round(share / def.bounty), 1, ENDLESS.maxCount);
    const lanes: LaneId[] = def.flying ? pick(airOpts) : pick(groundOpts);
    groups.push({ type, count, interval: clamp(ENDLESS.intervalBase / count, ENDLESS.intervalMin, ENDLESS.intervalMax), delay, lanes });
    remaining -= count * def.bounty;
    delay += range(ENDLESS.groupDelayMin, ENDLESS.groupDelayMax);
  }
  if (w % ENDLESS.bossEvery === 0) {
    const gl = map.groundLanes;
    groups.push({ type: 'leviathan', count: 1, interval: 0, delay: 0, lanes: [gl[0]!] });
    groups.push({ type: 'leviathan', count: 1, interval: 0, delay: 10, lanes: [gl[1 % gl.length]!] });
  }
  const def: WaveDef = { groups, storm: w % ENDLESS.stormEvery === 0 };
  if (endlessCache.size > 256) endlessCache.clear();
  endlessCache.set(key, def);
  return def;
}

/** Wave definition. `config` is optional so every existing caller is unchanged; the first-run opening overrides wave 1. */
export function getWaveDef(seed: number, w: number, config?: GameConfig): WaveDef {
  if (w === 1 && config?.opening === 'firstRun') return OPENING.wave1;
  if (config?.mission !== undefined) { // mission: the mission's own table wins for 1 ≤ w ≤ waves.length
    const mt = MISSIONS[config.mission]?.waves;
    if (mt && w >= 1 && w <= mt.length) return mt[w - 1]!;
  }
  const table = config?.map !== undefined ? waveTable(mapOfConfig(config).waves) : WAVES;
  if (w >= 1 && w <= table.length) return table[w - 1]!;
  return generateEndlessWave(seed, w, config?.map, config?.mapSeed);
}

/**
 * The wave a run actually plays: table / opening / endless definition, then the mutator transform (airRaid,
 * extraBoss). Used for starting waves, the bot's boss check and the UI preview, so all three agree.
 */
export function waveDefFor(s: GameState, w: number): WaveDef {
  return transformWave(getWaveDef(s.seed, w, s.config), s, w); // mods: transformWave hook
}

/** Seconds of the between-waves timer for this run. */
export function nextWaveTimer(s: GameState): number {
  return NEXT_WAVE_TIMER * s.mods.nextWaveTimerMult; // mods: nextWaveTimerMult
}

/** Spawn count of a group under the run's count multiplier: max(1, round(count × m)); identity keeps the table count. */
export function scaledCount(s: GameState, count: number): number {
  const m = s.mods.enemyCountMult; // mods: enemyCountMult
  return m === 1 ? count : Math.max(1, Math.round(count * m));
}

export function isBossWave(def: WaveDef): boolean {
  return def.groups.some((g) => ENEMIES[g.type].boss);
}

/**
 * Ground lane the next storm sweeps on a `storm: 'alternate'` map (P3-A): the lane after the previous storm's, first
 * ground lane for the first storm. Kept between storms so the alternation survives calm waves (and resume).
 */
export function nextStormSide(s: GameState): LaneId {
  const lanes = mapOf(s).groundLanes;
  const prev = s.stormSide !== undefined ? lanes.indexOf(s.stormSide) : -1;
  return lanes[(prev + 1) % lanes.length]!;
}

/** Start wave s.wave + 1: spawners, storm flag (and storm side on alternating maps), event. */
export function startNextWave(s: GameState): void {
  const w = ++s.wave;
  const def = waveDefFor(s, w);
  const storm = def.storm || s.mods.stormAlways; // mods: stormAlways
  s.storm = storm;
  if (storm && mapOf(s).storm === 'alternate') s.stormSide = nextStormSide(s); // table storms leave it undefined
  s.phase = 'playing';
  s.countdown = -1;
  s.waveRemaining[w] = s.waveRemaining[w] ?? 0;
  logWave(s, w, WAVE_CLEAN);
  for (const g of def.groups) {
    const count = scaledCount(s, g.count);
    s.spawners.push({ wave: w, group: count === g.count ? g : { ...g, count }, spawned: 0, timer: g.delay });
  }
  emit(s, { t: 'waveStart', wave: w, storm, boss: isBossWave(def) });
}

function hasSpawners(s: GameState, wave: number): boolean {
  for (const sp of s.spawners) if (sp.wave === wave) return true;
  return false;
}

/** Step 2: run spawners; start the next-wave timer when the current wave's last spawn is out. */
export function updateSpawners(s: GameState, dt: number): void {
  let alive = aliveCount(s);
  for (let i = 0; i < s.spawners.length; i++) {
    const sp = s.spawners[i]!;
    sp.timer -= dt;
    while (sp.timer <= 0 && sp.spawned < sp.group.count) {
      if (alive >= ENEMY_CAP) { sp.timer = Math.max(sp.timer, 0); break; } // pause at cap
      const g = sp.group;
      const lane = g.lanes[sp.spawned % g.lanes.length]!;
      spawnEnemy(s, g.type, lane, sp.wave, g.hpScale ?? 1, g.startDist?.[lane] ?? 0);
      alive++;
      sp.spawned++;
      sp.timer += g.interval;
    }
  }
  for (let i = s.spawners.length - 1; i >= 0; i--) {
    const sp = s.spawners[i]!;
    if (sp.spawned >= sp.group.count) {
      s.spawners.splice(i, 1);
      if (sp.wave === s.wave && !hasSpawners(s, sp.wave) && s.countdown < 0 && (s.endless || s.wave < s.mods.finalWave)) { // mods: finalWave
        s.countdown = nextWaveTimer(s);
      }
    }
  }
}

/** Pay clear bonuses for waves whose enemies are all dead or leaked and whose spawners are exhausted. */
export function checkWaveClears(s: GameState): void {
  for (const key of Object.keys(s.waveRemaining)) {
    const w = Number(key);
    if (s.waveRemaining[w] !== 0 || hasSpawners(s, w)) continue;
    delete s.waveRemaining[w];
    const cm = s.mods.clearBonusMult; // mods: clearBonusMult (P3-D Dividend)
    const bonus = cm === 1 ? clearBonus(w) : Math.round(clearBonus(w) * cm);
    addMoney(s, bonus, true);
    s.stats.wavesCleared++;
    logWave(s, w, WAVE_CLEAN);
    emit(s, { t: 'waveClear', wave: w, bonus });
    maybeOpenDraft(s, w); // P3-D Gauntlet: boss waves of an endless run open the boon draft
  }
}

export function allWavesCleared(s: GameState): boolean {
  return s.spawners.length === 0 && Object.keys(s.waveRemaining).length === 0;
}
