// Campaign missions (docs/tech/CAMPAIGN.md §4.2). Pure. A mission is a fixed run: its config comes from
// missionConfig(id), its rules from MissionDef (data/missions.ts) through the `// mission:` hooks (mods, state, waves,
// commands, fortress, step, snapshot, serialize, replay). A run without config.mission never gets s.mission, so every
// hook is skipped and the game is byte-identical to a build without this file.
// Imports (CAMPAIGN §4.3): data/missions, data/mutators (applyOp), data/enemies, fortress (seedFort), waves.
import { ENEMIES } from './data/enemies';
import { MISSIONS, type GoalDef, type MissionDef } from './data/missions';
import { applyOp } from './data/mutators';
import { seedFort } from './fortress';
import type { GameConfig, GameState, GoalView, MissionId, MissionState, RunMods } from './types';

/** The complete config of a mission run (replays must equal it, CAMPAIGN §4.5). */
export function missionConfig(id: MissionId): GameConfig {
  const d = MISSIONS[id];
  return { seed: d.seed, map: d.map, length: 'siege', difficulty: d.difficulty, mutators: [...d.mutators], mission: id };
}

/** buildMods hook (after the operation rule): the mission's wave count, then its ops. */
export function applyMission(m: RunMods, c: GameConfig): void {
  const d = c.mission !== undefined ? MISSIONS[c.mission] : undefined;
  if (!d) return;
  m.finalWave = d.waves.length;
  for (const o of d.ops) applyOp(m, o);
}

/** createGame hook (after initMech): s.mission for a mission config, and the mission's pre-installed fortress. */
export function initMission(s: GameState): void {
  const id = s.config.mission;
  const d = id !== undefined ? MISSIONS[id] : undefined;
  if (!d) return;
  s.mission = { id: d.id, maxLive: s.turrets.length, t0: -1, bossAt: -1, bossT: -1, endT: -1 };
  if (d.fortSeed) seedFort(s, d.fortSeed);
}

const finalIsBoss = (d: MissionDef): boolean => d.waves[d.waves.length - 1]?.groups.some((g) => ENEMIES[g.type].boss) ?? false;

/** Step 10b (after win / lose): polls the state like a mechanic does. */
export function updateMission(s: GameState): void {
  const m = s.mission;
  if (!m) return;
  const d = MISSIONS[m.id];
  if (s.turrets.length > m.maxLive) m.maxLive = s.turrets.length;
  if (m.t0 < 0 && s.wave >= 1) m.t0 = s.time;
  const last = d.waves.length;
  if (m.bossAt < 0 && s.wave >= last && finalIsBoss(d)) m.bossAt = s.time;
  if (m.bossAt >= 0 && m.bossT < 0 && !s.spawners.some((sp) => sp.wave === last) && !s.enemies.some((e) => ENEMIES[e.type].boss)) {
    m.bossT = s.time - m.bossAt;
  }
  if (m.endT < 0 && m.t0 >= 0 && s.phase === 'won') m.endT = s.time - m.t0;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** One goal's live view. `lost` as soon as it cannot be met any more; every open goal is lost when the run is lost. */
function goalView(s: GameState, m: MissionState, g: GoalDef): GoalView {
  const won = s.phase === 'won';
  let value: number;
  let met: boolean;
  let lost: boolean;
  switch (g.k) {
    case 'leaks':
      value = s.stats.leaks; met = won && value <= g.max; lost = value > g.max;
      break;
    case 'core':
      value = s.coreHp; met = won && value >= g.min; lost = value < g.min;
      break;
    case 'turrets':
      value = m.maxLive; met = won && value <= g.max; lost = value > g.max;
      break;
    case 'combo':
      value = s.combo.best; met = value >= g.min; lost = false;
      break;
    case 'time': {
      value = m.endT >= 0 ? m.endT : m.t0 >= 0 ? s.time - m.t0 : 0;
      met = won && m.endT >= 0 && m.endT <= g.max; lost = value > g.max;
      break;
    }
    case 'boss': {
      value = m.bossT >= 0 ? m.bossT : m.bossAt >= 0 ? s.time - m.bossAt : 0;
      met = m.bossT >= 0 && m.bossT <= g.max; lost = value > g.max;
      break;
    }
  }
  const target = 'max' in g ? g.max : g.min;
  const state: GoalView['state'] = met ? 'met' : lost || s.phase === 'lost' ? 'lost' : 'open';
  return { k: g.k, target, value: r3(value), state };
}

/** Both goals of the run's mission (throws outside a mission: callers check s.mission). */
export function goalViews(s: GameState): [GoalView, GoalView] {
  const m = s.mission;
  if (!m) throw new Error('goalViews: not a mission run');
  const [a, b] = MISSIONS[m.id].goals;
  return [goalView(s, m, a), goalView(s, m, b)];
}

/** Goals met in this run: bit 0 = goal A, bit 1 = goal B (0 unless won). */
export function goalMask(s: GameState): number {
  if (!s.mission || s.phase !== 'won') return 0;
  const [a, b] = goalViews(s);
  return (a.state === 'met' ? 1 : 0) | (b.state === 'met' ? 2 : 0);
}

/** 1 (won) + goals met in the same run; 0 unless phase === 'won'. */
export function missionStars(s: GameState): 0 | 1 | 2 | 3 {
  if (!s.mission || s.phase !== 'won') return 0;
  const mask = goalMask(s);
  return (1 + (mask & 1) + (mask >> 1)) as 1 | 2 | 3;
}
