// Wave scheduler, spawners, clear detection, endless generator.
import { ENEMY_CAP, FINAL_WAVE, NEXT_WAVE_TIMER } from './constants';
import { ENEMIES } from './data/enemies';
import { OPENING } from './data/opening';
import { ENDLESS, WAVES, clearBonus } from './data/waves';
import { addMoney } from './economy';
import { aliveCount, spawnEnemy } from './enemies';
import { emit } from './events';
import { clamp } from './math';
import { mixSeed, mulberry32 } from './rng';
import type { EnemyType, GameConfig, GameState, LaneId, WaveDef, WaveGroup } from './types';

export function budget(w: number): number {
  return ENDLESS.baseBudget * Math.pow(ENDLESS.growth, w - FINAL_WAVE);
}

const endlessCache = new Map<string, WaveDef>();

/** Deterministic per (seed, wave); does not consume game-state randomness. */
export function generateEndlessWave(seed: number, w: number): WaveDef {
  const key = `${seed}:${w}`;
  const cached = endlessCache.get(key);
  if (cached) return cached;
  const r = mulberry32(mixSeed(seed, w));
  const range = (a: number, b: number) => a + (b - a) * r();
  const pick = <T,>(arr: T[]): T => arr[Math.floor(r() * arr.length)]!;
  const entries = Object.entries(ENDLESS.weights) as [EnemyType, number][];
  const totalW = entries.reduce((a, [, v]) => a + v, 0);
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
    const lanes: LaneId[] = def.flying ? pick([['N'], ['S'], ['N', 'S']]) : pick([['A'], ['B'], ['A', 'B']]);
    groups.push({ type, count, interval: clamp(ENDLESS.intervalBase / count, ENDLESS.intervalMin, ENDLESS.intervalMax), delay, lanes });
    remaining -= count * def.bounty;
    delay += range(ENDLESS.groupDelayMin, ENDLESS.groupDelayMax);
  }
  if (w % ENDLESS.bossEvery === 0) {
    groups.push({ type: 'leviathan', count: 1, interval: 0, delay: 0, lanes: ['A'] });
    groups.push({ type: 'leviathan', count: 1, interval: 0, delay: 10, lanes: ['B'] });
  }
  const def: WaveDef = { groups, storm: w % ENDLESS.stormEvery === 0 };
  if (endlessCache.size > 256) endlessCache.clear();
  endlessCache.set(key, def);
  return def;
}

/** Wave definition. `config` is optional so every existing caller is unchanged; the first-run opening overrides wave 1. */
export function getWaveDef(seed: number, w: number, config?: GameConfig): WaveDef {
  if (w === 1 && config?.opening === 'firstRun') return OPENING.wave1;
  if (w >= 1 && w <= WAVES.length) return WAVES[w - 1]!;
  return generateEndlessWave(seed, w);
}

export function isBossWave(def: WaveDef): boolean {
  return def.groups.some((g) => ENEMIES[g.type].boss);
}

/** Start wave s.wave + 1: spawners, storm flag, event. */
export function startNextWave(s: GameState): void {
  const w = ++s.wave;
  const def = getWaveDef(s.seed, w, s.config);
  s.storm = def.storm;
  s.phase = 'playing';
  s.countdown = -1;
  s.waveRemaining[w] = s.waveRemaining[w] ?? 0;
  for (const g of def.groups) s.spawners.push({ wave: w, group: g, spawned: 0, timer: g.delay });
  emit(s, { t: 'waveStart', wave: w, storm: def.storm, boss: isBossWave(def) });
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
      if (sp.wave === s.wave && !hasSpawners(s, sp.wave) && s.countdown < 0 && (s.endless || s.wave < FINAL_WAVE)) {
        s.countdown = NEXT_WAVE_TIMER;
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
    const bonus = clearBonus(w);
    addMoney(s, bonus, true);
    s.stats.wavesCleared++;
    emit(s, { t: 'waveClear', wave: w, bonus });
  }
}

export function allWavesCleared(s: GameState): boolean {
  return s.spawners.length === 0 && Object.keys(s.waveRemaining).length === 0;
}
