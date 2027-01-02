// JSON-safe summary for the debug hook and HUD.
import { aliveCount } from './enemies';
import { forgePrice, fortRank, platingCap } from './fortress';
import { goalViews, missionStars } from './mission';
import { computeScore } from './score';
import type { GameState, MechState, Snapshot } from './types';

/** Deep copy of a mechanic state (plain data: numbers, strings, arrays, one nested object). */
function copyMech(m: MechState): MechState {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(m)) {
    out[k] = Array.isArray(v) ? [...v] : typeof v === 'object' && v !== null ? { ...v } : v;
  }
  return out as unknown as MechState;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function toSnapshot(s: GameState, loop: { paused: boolean; speed: number } = { paused: false, speed: 1 }): Snapshot {
  return {
    phase: s.phase, paused: loop.paused, speed: loop.speed, seed: s.seed, time: r3(s.time), tick: s.tick,
    wave: s.wave, countdown: r3(s.countdown), storm: s.storm, endless: s.endless,
    money: s.money, coreHp: s.coreHp, enemiesAlive: aliveCount(s), score: computeScore(s).score,
    stats: { ...s.stats, damageDealt: Math.round(s.stats.damageDealt), waveLog: [...s.stats.waveLog] },
    mods: { ...s.mods },
    combo: { count: s.combo.count, best: s.combo.best },
    turrets: s.turrets.map((t) => ({ id: t.id, padId: t.padId, type: t.type, level: t.level, branch: t.branch, mode: t.mode, stunned: t.stunT > 0 })),
    pads: s.pads.map((p) => ({ id: p.id, x: p.x, z: p.z, turretId: p.turretId })),
    abilities: {
      cannon: { level: s.abilities.cannon.level, cd: r3(s.abilities.cannon.cd) },
      orbital: { cd: r3(s.abilities.orbital.cd) },
      overcharge: { cd: r3(s.abilities.overcharge.cd), active: s.abilities.overcharge.activeT > 0 },
    },
    draft: s.draft ? { options: [...s.draft.options], wave: s.draft.wave } : null, // P3-D
    mech: s.mech ? copyMech(s.mech) : null, // MAPS2
    fort: s.fort ? { ...s.fort, gunCd: [...s.fort.gunCd], forgePrice: forgePrice(s), rank: fortRank(s), platingCap: platingCap(s) } : null, // fort:
    mission: s.mission ? { id: s.mission.id, goals: goalViews(s), stars: missionStars(s) } : null, // mission:
  };
}
