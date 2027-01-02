// createGame(config): initial state.
import { PREGAME_COUNTDOWN, START_MONEY } from './constants';
import { MISSIONS } from './data/missions';
import { OPENING } from './data/opening';
import { TURRETS } from './data/turrets';
import { startMoneyForWave } from './economy';
import { mapOf, mapOfConfig } from './map';
import { initMech } from './mechanics';
import { initMission } from './mission';
import { buildMods } from './mods';
import { getWaveDef } from './waves';
import type { GameConfig, GameState, Turret } from './types';

/** The first-run opening applies only to a run that starts at wave 1 (PHASE1 P1-B). */
export function openingActive(config: GameConfig): boolean {
  return config.opening === 'firstRun' && Math.max(1, Math.floor(config.startWave ?? 1)) === 1;
}

/** Pre-game countdown for a run: OPENING.countdown in the first-run opening, PREGAME_COUNTDOWN otherwise. */
export function pregameCountdown(config: GameConfig): number {
  return openingActive(config) ? OPENING.countdown : PREGAME_COUNTDOWN;
}

/** Yaw (atan2(dx, dz)) from a point toward the map's first gate: initial aim of a new turret. */
export function gateAim(s: GameState, x: number, z: number): number {
  const g = mapOf(s).gates[0]!;
  return Math.atan2(g.x - x, g.z - z);
}

/** Opening turrets (MapDef.opening): free (spent 0 → sell for 0), placed silently (no `build` event, no money change). */
function placeOpeningTurrets(s: GameState): void {
  for (const [padId, type] of mapOf(s).opening) {
    const pad = s.pads[padId];
    if (!pad || pad.turretId !== null) continue;
    const def = TURRETS[type];
    const t: Turret = {
      id: s.nextId++, padId, type, level: 1, branch: null, mode: def.defaultMode,
      cooldown: 0, stunT: 0, spent: 0, targetId: -1, rampHits: 0, rampTarget: -1, spin: 0, idleT: 0, pulseT: 0,
      aim: gateAim(s, pad.x, pad.z), x: pad.x, z: pad.z,
    };
    s.turrets.push(t);
    pad.turretId = t.id;
  }
}

export function createGame(config: GameConfig): GameState {
  const seed = config.seed | 0;
  const startWave = Math.max(1, Math.floor(config.startWave ?? 1));
  const mods = buildMods(config);
  const map = mapOfConfig(config);
  // mods: startMoneyMult (rounded once); an explicit config.startMoney (debug/tests) is taken as is
  const baseMoney = startWave > 1 ? startMoneyForWave(startWave, (w) => getWaveDef(seed, w)) : START_MONEY;
  const missionMoney = config.mission !== undefined ? MISSIONS[config.mission]?.money ?? null : null; // mission: own start Solite
  const money = config.startMoney ?? missionMoney ?? Math.round(baseMoney * mods.startMoneyMult);
  const s: GameState = {
    seed, rngState: seed, time: 0, tick: 0, phase: 'menu', endless: startWave > mods.finalWave, // mods: finalWave
    money, coreHp: mods.startCore, wave: startWave - 1, countdown: pregameCountdown(config), // mods: startCore
    spawners: [], waveRemaining: {}, storm: false,
    enemies: [], turrets: [], projectiles: [],
    pads: map.pads.map((p, id) => ({ id, x: p.x, z: p.z, turretId: null })),
    abilities: { cannon: { level: 1, cd: 0 }, orbital: { cd: 0, pending: null }, overcharge: { cd: 0, activeT: 0 } },
    combo: { count: 0, timer: 0, best: 0 },
    stats: {
      kills: 0, leaks: 0, spawned: 0, damageDealt: 0, earned: 0, earlyBonus: 0, wavesCleared: 0,
      waveLog: new Array<number>(startWave - 1).fill(0),
    },
    nextId: 1, events: [], config: { ...config, seed }, gameOverEmitted: false,
    mods,
  };
  initMech(s); // mech: MAPS2 map mechanic (assigns s.mech only when the map has one)
  initMission(s); // mission: CAMPAIGN §4.2 (assigns s.mission only for a mission config; seeds its fortress)
  if (openingActive(config)) placeOpeningTurrets(s);
  return s;
}
