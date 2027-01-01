// createGame(config): initial state.
import { START_CORE, START_MONEY, FINAL_WAVE, PREGAME_COUNTDOWN } from './constants';
import { PAD_POSITIONS } from './data/map';
import { OPENING } from './data/opening';
import { TURRETS } from './data/turrets';
import { startMoneyForWave } from './economy';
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

/** Opening turrets: free (spent 0 → sell for 0), placed silently (no `build` event, no money change). */
function placeOpeningTurrets(s: GameState): void {
  for (const [padId, type] of OPENING.turrets) {
    const pad = s.pads[padId];
    if (!pad || pad.turretId !== null) continue;
    const def = TURRETS[type];
    const t: Turret = {
      id: s.nextId++, padId, type, level: 1, branch: null, mode: def.defaultMode,
      cooldown: 0, stunT: 0, spent: 0, targetId: -1, rampHits: 0, rampTarget: -1, spin: 0, idleT: 0, pulseT: 0,
      aim: Math.atan2(46 - pad.x, 0 - pad.z), x: pad.x, z: pad.z,
    };
    s.turrets.push(t);
    pad.turretId = t.id;
  }
}

export function createGame(config: GameConfig): GameState {
  const seed = config.seed | 0;
  const startWave = Math.max(1, Math.floor(config.startWave ?? 1));
  const money = config.startMoney ?? (startWave > 1 ? startMoneyForWave(startWave, (w) => getWaveDef(seed, w)) : START_MONEY);
  const s: GameState = {
    seed, rngState: seed, time: 0, tick: 0, phase: 'menu', endless: startWave > FINAL_WAVE,
    money, coreHp: START_CORE, wave: startWave - 1, countdown: pregameCountdown(config),
    spawners: [], waveRemaining: {}, storm: false,
    enemies: [], turrets: [], projectiles: [],
    pads: PAD_POSITIONS.map((p, id) => ({ id, x: p.x, z: p.z, turretId: null })),
    abilities: { cannon: { level: 1, cd: 0 }, orbital: { cd: 0, pending: null }, overcharge: { cd: 0, activeT: 0 } },
    combo: { count: 0, timer: 0, best: 0 },
    stats: { kills: 0, leaks: 0, spawned: 0, damageDealt: 0, earned: 0, earlyBonus: 0, wavesCleared: 0 },
    nextId: 1, events: [], config: { ...config, seed }, gameOverEmitted: false,
  };
  if (openingActive(config)) placeOpeningTurrets(s);
  return s;
}
