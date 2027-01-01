import { FIXED_DT } from '../../src/sim/constants';
import { step } from '../../src/sim/step';
import { createBot, botTick, type BotOptions } from '../../src/sim/bot';
import { createGame } from '../../src/sim/state';
import type { GameConfig, GameState } from '../../src/sim/types';

export function run(s: GameState, seconds: number, each?: (s: GameState) => void): void {
  const n = Math.floor(seconds * 60 + 1e-6);
  for (let i = 0; i < n; i++) {
    each?.(s);
    step(s, FIXED_DT);
    s.events.length = 0;
  }
}

export function runBot(config: GameConfig, maxSeconds = 3600, opts?: BotOptions): GameState {
  const s = createGame(config);
  const bot = createBot(opts);
  const n = Math.floor(maxSeconds * 60);
  for (let i = 0; i < n; i++) {
    botTick(bot, s);
    step(s, FIXED_DT);
    s.events.length = 0;
    if (s.phase === 'won' || s.phase === 'lost') break;
  }
  return s;
}
