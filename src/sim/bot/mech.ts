// Bot play of map mechanics (MAPS2 §4.5). Only the Nightbloom gate needs decisions: grove pads are planted early by
// the hand-written build plan, and floods are environmental.
import { mapAction } from '../commands';
import { ENEMIES } from '../data/enemies';
import { mapOf } from '../map';
import type { GameState, MechanicDef, MechState } from '../types';
import { botCmd, type BotExec } from './exec';

/** Switch when the closed branch's charge leads the open one's by at least this much. */
export const BOT_GATE_DELTA = 0.45;
/** …or when the open branch is spent (≤ BOT_GATE_SPENT) and the other has at least BOT_GATE_READY. */
export const BOT_GATE_SPENT = 0.05;
export const BOT_GATE_READY = 0.3;
/** Minimum sim seconds between two bot switches (no flip-flop on the cooldown edge). */
export const BOT_GATE_HOLD = 12;

type GateDef = Extract<MechanicDef, { kind: 'gates' }>;
type GateSt = Extract<MechState, { kind: 'gates' }>;

/** Sum of build spend over the turrets on branch `b`'s pads. */
function branchSpend(s: GameState, def: GateDef, b: 0 | 1): number {
  let sum = 0;
  for (const t of s.turrets) if (def.padBranch[t.padId] === b) sum += t.spent;
  return sum;
}

/** Bot-side memory of the gate (never part of the sim state). */
export interface GateMemory { gateAt?: number }

export function botMech(bot: BotExec & GateMemory, s: GameState): void {
  const def = mapOf(s).mechanic;
  if (!def || def.kind !== 'gates' || !s.mech || s.mech.kind !== 'gates') return;
  const st = s.mech as GateSt;
  if (st.cd > 0) return;
  const toggle = () => { if (botCmd(bot, s, { c: 'mapAction', id: 0 }, () => mapAction(s, 0)).ok) bot.gateAt = s.time; };
  // 1 a boss on the approach: route it into the better-built branch (ties → north) and hold
  let bossApproach = false;
  for (const e of s.enemies) {
    if (e.hp > 0 && ENEMIES[e.type].boss && !ENEMIES[e.type].flying && e.dist < def.fork) { bossApproach = true; break; }
  }
  if (bossApproach) {
    const target: 0 | 1 = branchSpend(s, def, 1) > branchSpend(s, def, 0) ? 1 : 0;
    if (st.open !== target) toggle();
    return;
  }
  // 2 rest the spent branch, send the column into the charged one (not sooner than BOT_GATE_HOLD after a switch)
  if (bot.gateAt !== undefined && s.time - bot.gateAt < BOT_GATE_HOLD) return;
  const open = st.charge[st.open];
  const other = st.charge[st.open === 0 ? 1 : 0];
  if (other - open >= BOT_GATE_DELTA || (open <= BOT_GATE_SPENT && other >= BOT_GATE_READY)) toggle();
}
