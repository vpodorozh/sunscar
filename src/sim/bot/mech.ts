// Bot play of map mechanics (MAPS2 §4.5, CAMPAIGN §3.1). The Nightbloom gate and the Mirror Flats sun beam need
// decisions: grove pads and vents are handled by the hand-written build plan, and floods are environmental.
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
  if (def?.kind === 'beam' && s.mech?.kind === 'beam') { botBeam(bot, s, def, s.mech); return; }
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

// ---- CAMPAIGN §3.1: Mirror Flats sun beam ----

type BeamDef = Extract<MechanicDef, { kind: 'beam' }>;
type BeamSt = Extract<MechState, { kind: 'beam' }>;

/** Move when another zone holds at least this much more enemy HP than the lit one (×, CAMPAIGN §3.1: 40 %). */
export const BOT_BEAM_LEAD = 1.4;
/** Lane units in front of a zone counted with it (what walks in while the mirrors turn). */
export const BOT_BEAM_AHEAD = 8;

/** HP (shield included) of the ground enemies inside zone `i` or about to enter it. */
export function beamZoneHp(s: GameState, def: BeamDef, i: number): number {
  const z = def.zones[i]!;
  let sum = 0;
  for (const e of s.enemies) {
    if (e.hp <= 0 || e.lane !== z.lane || ENEMIES[e.type].flying) continue;
    if (e.dist >= z.from - BOT_BEAM_AHEAD && e.dist <= z.to) sum += e.hp + e.shield;
  }
  return sum;
}

function botBeam(bot: BotExec, s: GameState, def: BeamDef, st: BeamSt): void {
  if (st.t > 0) return;
  const cur = beamZoneHp(s, def, st.zone);
  let best = -1;
  let bestHp = cur * BOT_BEAM_LEAD;
  const n = Math.min(4, def.zones.length);
  for (let i = 0; i < n; i++) {
    if (i === st.zone) continue;
    const hp = beamZoneHp(s, def, i);
    if (hp > bestHp && hp > 0) { best = i; bestHp = hp; }
  }
  if (best >= 0) botCmd(bot, s, { c: 'mapAction', id: best }, () => mapAction(s, best));
}
