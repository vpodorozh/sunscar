// Bot Fortress Works (FORTRESS §5). `surplus` (default, the reference player) waits until the run is saturated (every
// turret level 4, no empty pad left in the plan or the pad limit reached, cannon maxed or disabled), then buys one
// card or forges one crystal per tick. `rush` (balance guard) buys ARRAY up to tier 3 from wave 8 ahead of turret
// upgrades. The flash fires on panic or on a boss in reach with a crowd.
import { CANNON_LEVELS } from '../data/abilities';
import { FORT_PERMANENT, type FortTrack } from '../data/fortress';
import { fireFlash, forge, forgePrice, fortify, platingCap, trackCost } from '../fortress';
import type { GameState } from '../types';
import type { BotScan } from './abilities';
import { botPlan } from './build';
import { botCmd } from './exec';
import type { Bot } from './index';

/** The flash fires on a boss in reach only with at least this many targetable enemies alive. */
export const BOT_FLASH_CROWD = 8;
/** `rush`: ARRAY tiers bought ahead of turret upgrades, from this wave. */
export const BOT_RUSH = { wave: 8, tiers: 3 } as const;

/** Nothing left to buy with Solite: every turret maxed, the plan built (or the pad limit hit), the cannon maxed. */
export function saturated(s: GameState): boolean {
  for (const t of s.turrets) if (t.level < 4) return false;
  const atLimit = s.mods.padLimit !== null && s.turrets.length >= s.mods.padLimit;
  if (!atLimit) for (const [padId] of botPlan(s)) if (s.pads[padId]!.turretId === null) return false;
  return !s.mods.cannonEnabled || s.abilities.cannon.level >= CANNON_LEVELS.length;
}

/** Card the bot is saving for (null: nothing can be bought). With no turret possible (padLimit 0) ARRAY is skipped. */
export function fortTarget(s: GameState): FortTrack | null {
  if (trackCost(s, 'flash').ok) return 'flash';
  if (s.coreHp < s.mods.startCore && (s.fort?.plating ?? 0) < platingCap(s)) return 'plating';
  let best: FortTrack | null = null;
  let bestN = Infinity;
  const noTurrets = s.mods.padLimit === 0; // CAMPAIGN §4.6: fortress-only mission (ARRAY boosts turrets only)
  for (const t of FORT_PERMANENT) {
    if (noTurrets && t === 'array') continue;
    if (!trackCost(s, t).ok) continue;
    const n = s.fort?.[t as 'array'] ?? 0;
    if (n < bestN) { best = t; bestN = n; }
  }
  return best;
}

/** Fortify `t` if the Oasite is there, else forge if affordable. Returns true when a command was issued. */
function buyToward(bot: Bot, s: GameState, t: FortTrack): boolean {
  const c = trackCost(s, t);
  if (!c.ok) return false;
  if ((s.fort?.oasite ?? 0) >= c.cost) return botCmd(bot, s, { c: 'fortify', track: t }, () => fortify(s, t)).ok;
  if (s.money >= forgePrice(s)) return botCmd(bot, s, { c: 'forge' }, () => forge(s)).ok;
  return false;
}

/** Called from botTick after useAbilities and before spend. Returns true when turret spending must wait this tick. */
export function botFort(bot: Bot, s: GameState, sc: BotScan): boolean {
  const f = s.fort;
  if (f && f.charge > 0 && f.flashCd <= 0 && f.flashT < 0 && (sc.panic || (sc.bossInReach && sc.alive >= BOT_FLASH_CROWD))) {
    botCmd(bot, s, { c: 'fireFlash' }, () => fireFlash(s));
  }
  if (bot.opts.fortress === 'rush' && s.wave >= BOT_RUSH.wave && (f?.array ?? 0) < BOT_RUSH.tiers && !saturated(s)) {
    buyToward(bot, s, 'array');
    return true; // saving for it: no turret spending meanwhile
  }
  if (!saturated(s)) return false;
  const t = fortTarget(s);
  return t !== null && buyToward(bot, s, t);
}


