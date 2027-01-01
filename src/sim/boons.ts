// Gauntlet boon draft (roadmap 3.5, PHASE3 §P3-D). After every boss wave (each ENDLESS.bossEvery-th wave) of an
// endless run clears, the sim opens a draft: `s.draft = { options, wave }`, phase stays 'playing', the next-wave
// countdown freezes (step.ts) and early calls are refused until `chooseBoon` (commands.ts) applies one boon.
// Offers come from mixSeed(seed ^ DRAFT_SALT, wave): no game-rng consumption, deterministic per seed, wave and state.
import { BOON_IDS, BOONS, DRAFT_SALT, DRAFT_SIZE, REFUND_CAP, isBoonId, type BoonDef, type BoonId, type BoonNeed } from './data/boons';
import { ENDLESS } from './data/waves';
import { addMoney } from './economy';
import { emit } from './events';
import { mixSeed, mulberry32 } from './rng';
import type { GameState, RunMods } from './types';

export function boonStacks(m: RunMods, id: BoonId): number {
  return m.boons?.[id] ?? 0;
}

function needMet(s: GameState, n: BoonNeed): boolean {
  const m = s.mods;
  if (typeof n === 'object') return s.turrets.some((t) => t.type === n.type);
  switch (n) {
    case 'turrets': return s.turrets.length > 0;
    case 'cannon': return m.cannonEnabled;
    case 'overcharge': return !m.overchargePermanent && !m.overchargeWave;
    case 'damaged': return s.coreHp < m.startCore;
    case 'freePad': return s.pads.some((p) => p.turretId === null) && (m.padLimit === null || s.turrets.length < m.padLimit);
    case 'upgradable': return s.turrets.some((t) => t.level < 4);
    case 'refund': return m.sellRefund < REFUND_CAP - 1e-9;
  }
}

/** A boon can be offered / picked now: under its stack cap and every need met (never a dead pick). */
export function isBoonLive(s: GameState, b: BoonDef): boolean {
  return boonStacks(s.mods, b.id) < b.cap && b.needs.every((n) => needMet(s, n));
}

/** Waves after which a Gauntlet draft opens: endless, past the run's final wave, on the boss cadence. */
export function isDraftWave(s: GameState, w: number): boolean {
  return s.endless && w > s.mods.finalWave && w % ENDLESS.bossEvery === 0; // mods: finalWave
}

/**
 * Up to DRAFT_SIZE distinct live boons, weighted draw without replacement in BOON_IDS order. Pure: reads the state,
 * consumes no game randomness.
 */
export function drawOptions(s: GameState, wave: number): BoonId[] {
  const r = mulberry32(mixSeed(s.seed ^ DRAFT_SALT, wave));
  const pool = BOON_IDS.filter((id) => isBoonLive(s, BOONS[id]));
  const out: BoonId[] = [];
  while (out.length < DRAFT_SIZE && pool.length) {
    let total = 0;
    for (const id of pool) total += BOONS[id].weight;
    let roll = r() * total;
    let k = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      roll -= BOONS[pool[i]!].weight;
      if (roll < 0) { k = i; break; }
    }
    out.push(pool[k]!);
    pool.splice(k, 1);
  }
  return out;
}

/** Open a draft for `wave` (no-op when one is already open or nothing is live). Emits draftOpen. */
export function openDraft(s: GameState, wave: number): boolean {
  if (s.draft) return false;
  const options = drawOptions(s, wave);
  if (!options.length) return false;
  s.draft = { options, wave };
  emit(s, { t: 'draftOpen', wave, options: [...options] });
  return true;
}

/** Called for each cleared wave (waves.ts checkWaveClears): opens the Gauntlet draft on draft waves. */
export function maybeOpenDraft(s: GameState, w: number): void {
  if (isDraftWave(s, w)) openDraft(s, w);
}

/** Apply one stack of boon `id` to the run (RunMods builder, OVERVIEW C-6) plus its immediate effects. */
export function applyBoon(s: GameState, id: BoonId, wave = s.wave): void {
  const m = s.mods;
  for (const e of BOONS[id].effects) {
    switch (e.k) {
      case 'mul': (m[e.field] as number) = (m[e.field] as number) * e.v; break;
      case 'add': (m[e.field] as number) = (m[e.field] as number) + e.v; break;
      case 'flag': m[e.field] = true; break;
      case 'typeDmg': m.typeDmgMult = { ...m.typeDmgMult, [e.type]: (m.typeDmgMult[e.type] ?? 1) * e.v }; break;
      case 'echo': m.echoShots = { ...m.echoShots, [e.type]: (m.echoShots[e.type] ?? 0) + e.v }; break;
      case 'money': addMoney(s, e.base + e.perWave * wave, true); break;
      case 'core': s.coreHp = Math.min(m.startCore, s.coreHp + e.v); break;
    }
  }
  if (m.sellRefund > REFUND_CAP) m.sellRefund = REFUND_CAP;
  m.boons = { ...m.boons, [id]: boonStacks(m, id) + 1 };
}

/** Validate and apply a draft pick; closes the draft. Returns false for no draft / an id not on offer. */
export function pickBoon(s: GameState, id: unknown): boolean {
  const d = s.draft;
  if (!d || !isBoonId(id) || !d.options.includes(id)) return false;
  s.draft = null;
  applyBoon(s, id, d.wave);
  emit(s, { t: 'boonPick', id, wave: d.wave });
  return true;
}
