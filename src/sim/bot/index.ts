// Deterministic greedy autoplayer (balance tests, ?autoplay). PLAN M2 task 9, revised in M5 (docs/BALANCE.md); split in
// P3-0 into abilities.ts (orbital / cannon / overcharge), build.ts (upgrades, build plan, autoPlan) and boons.ts (P3-D).
import { callNextWave, startGame } from '../commands';
import { isBossWave, waveDefFor } from '../waves';
import type { Branch, GameState } from '../types';
import { scan, useAbilities } from './abilities';
import { botBoons } from './boons';
import { spend } from './build';
import { botCmd } from './exec';
import { botMech } from './mech';
import { botFort } from './fort';
import type { Recorder } from '../replay';

export { BOT_OVERCHARGE_BOSS_FRAC, BOT_OVERCHARGE_PANIC_FRAC, cannonTarget, densestCluster } from './abilities';
export { BOT_ROLE_MIX, autoPlan, botPlan } from './build';

export const BOT_INTERVAL = 0.5;

export interface BotOptions {
  upgrades?: boolean; // default true (turrets and the Bastion Cannon)
  build?: boolean; // default true
  branch?: Branch; // default 'A'
  orbital?: boolean; // default true
  cannon?: boolean; // default true
  overcharge?: boolean; // default true
  callEarly?: boolean; // default true (never while a boss is alive, never into a boss wave)
  mapActions?: boolean; // default true (MAPS2 map mechanic actions: the Nightbloom gate)
  /** Fortress Works (FORTRESS §5): 'surplus' (default) after saturation, 'rush' (balance guard), 'off'. */
  fortress?: 'surplus' | 'rush' | 'off';
}

/** `rec` (P4-C): record every command the bot issues (replay tests); absent in play and balance runs. */
export interface Bot { nextAt: number; opts: Required<BotOptions>; rec?: Recorder; /** MAPS2: time of the bot's last gate switch. */ gateAt?: number }

export function createBot(opts: BotOptions = {}): Bot {
  return {
    nextAt: 0,
    opts: { upgrades: true, build: true, branch: 'A', orbital: true, cannon: true, overcharge: true, callEarly: true, mapActions: true, fortress: 'surplus', ...opts },
  };
}

/** Call every frame/step; acts at most once per BOT_INTERVAL of sim time. */
export function botTick(bot: Bot, s: GameState): void {
  if (s.phase === 'menu') { botCmd(bot, s, { c: 'start' }, () => startGame(s)); bot.nextAt = s.time; }
  if (s.phase !== 'countdown' && s.phase !== 'playing') return;
  botBoons(bot, s); // P3-D: boon draft pick (stub: no-op)
  if (s.time + 1e-9 < bot.nextAt) return;
  bot.nextAt = s.time + BOT_INTERVAL;

  const sc = scan(s);
  // 1–3 abilities
  useAbilities(bot, s, sc);
  if (bot.opts.mapActions) botMech(bot, s); // MAPS2: gate switching (no-op on maps without a gate)
  // fort: Fortress Works (after abilities, before spend)
  const fortSpent = bot.opts.upgrades && bot.opts.fortress !== 'off' ? botFort(bot, s, sc) : false;
  // 4–5 upgrades / build
  if (!fortSpent) spend(bot, s);
  // 6 call waves early, except while a boss is alive or when the next wave is a boss wave
  if (bot.opts.callEarly && s.countdown > 0 && !sc.bossAlive && !isBossWave(waveDefFor(s, s.wave + 1))) botCmd(bot, s, { c: 'callNextWave' }, () => callNextWave(s));
}
