// createGame(config): initial state.
import { START_CORE, START_MONEY, FINAL_WAVE, PREGAME_COUNTDOWN } from './constants';
import { PAD_POSITIONS } from './data/map';
import { startMoneyForWave } from './economy';
import { getWaveDef } from './waves';
import type { GameConfig, GameState } from './types';

export function createGame(config: GameConfig): GameState {
  const seed = config.seed | 0;
  const startWave = Math.max(1, Math.floor(config.startWave ?? 1));
  const money = config.startMoney ?? (startWave > 1 ? startMoneyForWave(startWave, (w) => getWaveDef(seed, w)) : START_MONEY);
  return {
    seed, rngState: seed, time: 0, tick: 0, phase: 'menu', endless: startWave > FINAL_WAVE,
    money, coreHp: START_CORE, wave: startWave - 1, countdown: PREGAME_COUNTDOWN,
    spawners: [], waveRemaining: {}, storm: false,
    enemies: [], turrets: [], projectiles: [],
    pads: PAD_POSITIONS.map((p, id) => ({ id, x: p.x, z: p.z, turretId: null })),
    abilities: { cannon: { level: 1, cd: 0 }, orbital: { cd: 0, pending: null }, overcharge: { cd: 0, activeT: 0 } },
    combo: { count: 0, timer: 0, best: 0 },
    stats: { kills: 0, leaks: 0, spawned: 0, damageDealt: 0, earned: 0, earlyBonus: 0, wavesCleared: 0 },
    nextId: 1, events: [], config: { ...config, seed }, gameOverEmitted: false,
  };
}
