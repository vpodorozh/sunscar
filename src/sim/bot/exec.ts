// Optional command recording for the bot (P4-C replay tests). Without a recorder the bot calls the sim commands
// directly with exact coordinates (golden runs unchanged); with one, every command goes through Recorder.exec, which
// applies the quantised form that a replay of the run will see.
import type { Command, Recorder } from '../replay';
import { quantize } from '../replay';
import type { GameState, Result } from '../types';

export interface BotExec { rec?: Recorder }

export function botCmd(bot: BotExec, s: GameState, c: Command, direct: () => Result): Result {
  return bot.rec ? bot.rec.exec(s, c) : direct();
}

export const q = quantize;
