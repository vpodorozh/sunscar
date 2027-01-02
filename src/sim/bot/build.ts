// Bot economy: cheapest upgrade first, else build the next plan entry (split from sim/bot.ts in P3-0). The plan is the
// map's hand-written botPlan when present, else autoPlan: pads scored by lane coverage per turret, types chosen by
// cycling BOT_ROLE_MIX over the available turrets' botRole (so new maps and new turrets need no bot edits).
import { CANNON_LEVELS } from '../data/abilities';
import { MISSIONS } from '../data/missions';
import { TURRETS, TURRET_TYPES } from '../data/turrets';
import { chooseBranch, placeTurret, upgradeCannon, upgradeTurret } from '../commands';
import { branchCost, buildCost, upgradeCost } from '../economy';
import { getMap, mapOf, type CompiledMap } from '../map';
import { pointAt } from '../path';
import type { BotRole, Branch, GameState, MapId, Turret, TurretType, Vec2 } from '../types';
import type { Bot } from './index';
import { botCmd } from './exec';

/** Role sequence the auto-planner cycles through (a role with no available turret falls back to 'dps'). */
export const BOT_ROLE_MIX: readonly BotRole[] = ['dps', 'dps', 'splash', 'control', 'dps', 'air', 'line', 'area', 'splash', 'dps', 'line', 'area', 'air', 'control'];
/** Lane sample spacing (world units) for pad coverage scores. */
export const LANE_SAMPLE_STEP = 2;

type Plan = readonly [number, TurretType][];
const planCache = new Map<string, Plan>();

function lanePoints(map: CompiledMap, air: boolean): Vec2[] {
  const out: Vec2[] = [];
  for (const id of air ? map.airLanes : map.groundLanes) {
    const p = map.paths[id];
    if (!p) continue;
    for (let d = 0; d <= p.length; d += LANE_SAMPLE_STEP) out.push(pointAt(p, d));
  }
  return out;
}

/** Lane samples a turret of `type` would cover from `pad` (level-1 range, min range respected). */
function coverage(pad: Vec2, type: TurretType, ground: Vec2[], air: Vec2[]): number {
  const def = TURRETS[type];
  const st = def.levels[0];
  const r2 = st.range * st.range;
  const m2 = (st.minRange ?? 0) ** 2;
  const count = (pts: Vec2[]) => {
    let n = 0;
    for (const q of pts) {
      const d2 = (q.x - pad.x) ** 2 + (q.z - pad.z) ** 2;
      if (d2 <= r2 && d2 >= m2) n++;
    }
    return n;
  };
  let n = def.canHitGround ? count(ground) : 0;
  if (def.canHitAir) n += (def.airFirst ? 2 : 1) * count(air);
  return n;
}

/** Deterministic build plan for a map from lane coverage × turret roles; covers every pad once. */
export function autoPlan(mapOrId: MapId | CompiledMap, types: readonly TurretType[] = TURRET_TYPES): Plan {
  const map = typeof mapOrId === 'string' ? getMap(mapOrId) : mapOrId;
  const key = `${map.key}|${types.join(',')}`;
  const hit = planCache.get(key);
  if (hit) return hit;
  if (planCache.size > 128) planCache.clear(); // generated maps (P4-F): bounded, like the endless-wave cache
  const ground = lanePoints(map, false);
  const air = lanePoints(map, true);
  const free = new Set(map.pads.map((_, i) => i));
  const plan: [number, TurretType][] = [];
  const fallback = types.find((t) => TURRETS[t].botRole === 'dps') ?? types[0];
  const seen = new Map<BotRole, number>();
  for (let i = 0; free.size > 0 && fallback !== undefined; i++) {
    const role = BOT_ROLE_MIX[i % BOT_ROLE_MIX.length]!;
    // P3-B: turrets sharing a role (Lance / Rail, Arc / Stasis) take turns instead of the first one winning every slot
    const same = types.filter((t) => TURRETS[t].botRole === role);
    const n = seen.get(role) ?? 0;
    seen.set(role, n + 1);
    const type = same.length > 0 ? same[n % same.length]! : fallback;
    let best = -1;
    let bestN = -1;
    for (const id of free) {
      const n = coverage(map.pads[id]!, type, ground, air);
      if (n > bestN || (n === bestN && id < best)) { best = id; bestN = n; }
    }
    free.delete(best);
    plan.push([best, type]);
  }
  planCache.set(key, plan);
  return plan;
}

/**
 * Build order of the run's map: MapDef.botPlan when present (The Scar's is the phase-1 order), else autoPlan. A
 * mission run (CAMPAIGN §4.6, P0 minimum; package D refines) uses MissionDef.botPlan, else autoPlan over the mission's
 * allowed turrets; either way filtered by `allow`.
 */
export function botPlan(s: GameState): Plan {
  const m = mapOf(s);
  const mission = s.config.mission !== undefined ? MISSIONS[s.config.mission] : undefined;
  if (mission) {
    const allow = mission.allow;
    if (allow && allow.length === 0) return [];
    const types = allow ? TURRET_TYPES.filter((t) => allow.includes(t)) : TURRET_TYPES;
    const plan = mission.botPlan && mission.botPlan.length > 0 ? mission.botPlan : autoPlan(m, types);
    return allow ? plan.filter(([, t]) => allow.includes(t)) : plan;
  }
  return m.botPlan && m.botPlan.length > 0 ? m.botPlan : autoPlan(m);
}

function nextUpgradeCost(s: GameState, t: Turret, branch: Branch): number | null {
  if (t.level === 4) return null;
  return upgradeCost(s, t) ?? branchCost(s, t, branch);
}

/** Steps 4–5 of a bot tick: buy the cheapest upgrade (turret or cannon) if affordable; else build next. */
export function spend(bot: Bot, s: GameState): void {
  const o = bot.opts;
  let acted = false;
  if (o.upgrades) {
    let best: Turret | null = null;
    let bestCost = Infinity;
    for (const t of s.turrets) {
      const c = nextUpgradeCost(s, t, o.branch);
      if (c !== null && (c < bestCost || (c === bestCost && best && t.id < best.id))) { best = t; bestCost = c; }
    }
    const cl = s.abilities.cannon.level;
    const cannonCost = o.cannon && s.mods.cannonEnabled && cl < CANNON_LEVELS.length ? CANNON_LEVELS[cl]!.cost : Infinity;
    if (cannonCost < bestCost) {
      if (cannonCost <= s.money) { botCmd(bot, s, { c: 'upgradeCannon' }, () => upgradeCannon(s)); acted = true; }
    } else if (best && bestCost <= s.money) {
      const id = best.id;
      if (best.level === 3) botCmd(bot, s, { c: 'chooseBranch', id, b: o.branch }, () => chooseBranch(s, id, o.branch));
      else botCmd(bot, s, { c: 'upgradeTurret', id }, () => upgradeTurret(s, id));
      acted = true;
    }
  }
  const atLimit = s.mods.padLimit !== null && s.turrets.length >= s.mods.padLimit; // mods: padLimit (Budget)
  if (!acted && o.build && !atLimit) {
    for (const [padId, type] of botPlan(s)) {
      if (s.pads[padId]!.turretId !== null) continue;
      if (buildCost(s, type) <= s.money) botCmd(bot, s, { c: 'placeTurret', pad: padId, type }, () => placeTurret(s, padId, type));
      break; // strictly in order
    }
  }
}
