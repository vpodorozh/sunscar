// Fortress Works (docs/tech/FORTRESS.md §4.3): forge Solite into Oasite, spend Oasite on fortress cards, wall guns,
// plating and the Green Flash. Pure. `s.fort` is absent until the first successful forge, so a run that never forges
// is byte-identical to a build without this file. enemies.ts / damage.ts must NOT import this module (ESM cycle): the
// leak hook reads `s.fort` directly.
import { FORT, FORT_TRACKS, type FortTrack } from './data/fortress';
import { ENEMIES } from './data/enemies';
import { MISSIONS } from './data/missions';
import { applyDamage, applyStun } from './damage';
import { trySpend } from './economy';
import { emit } from './events';
import { laneOf, mapOf } from './map';
import { dist2 } from './math';
import { isTargetable } from './targeting';
import type { Enemy, FailReason, FortState, GameState, Result } from './types';

const OK: Result = { ok: true };
const fail = (reason: FailReason): Result => ({ ok: false, reason });
const active = (s: GameState) => s.phase === 'countdown' || s.phase === 'playing';
/** mission: Fortress Works switched off by the run's mission (MissionDef.fort false). */
const fortOff = (s: GameState): boolean => s.config.mission !== undefined && MISSIONS[s.config.mission]?.fort === false;

/** 1 + cap × (1 − r^n): the saturating curve of every permanent track. */
export function curve(c: { readonly cap: number; readonly r: number }, n: number): number {
  return 1 + c.cap * (1 - Math.pow(c.r, n));
}

/** Price in Solite of the next Oasite crystal. */
export function forgePrice(s: GameState): number {
  const n = s.fort?.forged ?? 0;
  return Math.round(FORT.forge.base * Math.pow(FORT.forge.growth, n));
}

/** Oasite cost of the next tier of a permanent track that already has `tier` tiers. */
export function tierCost(tier: number): number {
  return FORT.tierBase + Math.floor(tier / FORT.tierStep);
}

/** ARRAY + BATTERY + BASTION tiers. */
export function fortRank(s: GameState): number {
  const f = s.fort;
  return f ? f.array + f.battery + f.bastion : 0;
}

export function platingCap(s: GameState): number {
  return Math.ceil(s.mods.startCore * FORT.plating.capFrac);
}

/** Wall guns mounted. */
export function gunCount(s: GameState): number {
  return Math.min(FORT.battery.guns, s.fort?.battery ?? 0);
}

/** Damage of one wall-gun shot. */
export function gunDamage(s: GameState): number {
  const b = FORT.battery;
  const over = (s.fort?.battery ?? 0) - b.guns;
  return over > 0 ? b.dmg * curve(b, over) : b.dmg;
}

/** Multiplier of ARRAY / BASTION at tier n (for UI deltas). */
export function trackMult(t: 'array' | 'bastion' | 'battery', n: number): number {
  if (t === 'battery') return n > FORT.battery.guns ? curve(FORT.battery, n - FORT.battery.guns) : 1;
  return curve(FORT[t], n);
}

/** Requirement + cost of the next purchase on a card (Oasite affordability is NOT checked here). */
export function trackCost(s: GameState, t: FortTrack): { ok: true; cost: number } | { ok: false; reason: FailReason } {
  const f = s.fort;
  switch (t) {
    case 'array': return { ok: true, cost: tierCost(f?.array ?? 0) };
    case 'battery': return { ok: true, cost: tierCost(f?.battery ?? 0) };
    case 'bastion':
      if (!s.mods.cannonEnabled) return { ok: false, reason: 'disabled' }; // mods: cannonEnabled (No Bastion)
      if (s.abilities.cannon.level < FORT.bastion.cannonLevel) return { ok: false, reason: 'invalid' };
      return { ok: true, cost: tierCost(f?.bastion ?? 0) };
    case 'plating':
      if ((f?.plating ?? 0) >= platingCap(s)) return { ok: false, reason: 'maxLevel' };
      return { ok: true, cost: FORT.plating.cost };
    case 'flash':
      if (fortRank(s) < FORT.flash.rank) return { ok: false, reason: 'invalid' };
      if ((f?.charge ?? 0) > 0) return { ok: false, reason: 'maxLevel' };
      return { ok: true, cost: FORT.flash.cost };
    default: return { ok: false, reason: 'invalid' };
  }
}

function newFort(): FortState {
  return {
    oasite: 0, forged: 0, array: 0, battery: 0, bastion: 0, plating: 0, charge: 0,
    flashCd: 0, flashT: -1, gunCd: new Array<number>(FORT.battery.guns).fill(0), flashes: 0,
  };
}

function gate0(s: GameState): { x: number; z: number } {
  return mapOf(s).gates[0]!;
}

/** Convert Solite into one Oasite crystal. */
export function forge(s: GameState): Result {
  if (!active(s)) return fail('phase');
  if (fortOff(s)) return fail('disabled'); // mission: fort false
  const price = forgePrice(s);
  if (!trySpend(s, price)) return fail('money');
  const f = (s.fort ??= newFort());
  f.oasite++;
  f.forged++;
  const g = gate0(s);
  emit(s, { t: 'fort', k: 'forge', a: price, b: f.oasite, x: g.x, z: g.z });
  return OK;
}

/** Buy the next tier / plates / charge of a card with Oasite. */
export function fortify(s: GameState, t: FortTrack): Result {
  if (!active(s)) return fail('phase');
  if (fortOff(s)) return fail('disabled'); // mission: fort false
  if (!(FORT_TRACKS as readonly string[]).includes(t)) return fail('invalid');
  const c = trackCost(s, t);
  if (!c.ok) return c;
  const f = s.fort;
  if (!f || f.oasite < c.cost) return fail('money');
  f.oasite -= c.cost;
  const m = s.mods;
  let tier: number;
  switch (t) {
    case 'array':
      m.turretDmgMult = (m.turretDmgMult * curve(FORT.array, f.array + 1)) / curve(FORT.array, f.array); // mods: turretDmgMult
      tier = ++f.array;
      break;
    case 'bastion':
      m.cannonDmgMult = (m.cannonDmgMult * curve(FORT.bastion, f.bastion + 1)) / curve(FORT.bastion, f.bastion); // mods: cannonDmgMult
      tier = ++f.bastion;
      break;
    case 'battery': {
      tier = ++f.battery;
      const b = FORT.battery;
      if (tier <= b.guns) f.gunCd[tier - 1] = (tier - 1) / (b.rate * b.guns); // staggered, not in unison
      break;
    }
    case 'plating':
      tier = f.plating = Math.min(platingCap(s), f.plating + FORT.plating.plates);
      break;
    default: // flash
      tier = f.charge = 1;
      break;
  }
  const g = gate0(s);
  emit(s, { t: 'fort', k: 'fortify', a: FORT_TRACKS.indexOf(t), b: tier, x: g.x, z: g.z });
  return OK;
}

/** Spend the held Green Flash charge: the shockwave lands after FORT.flash.delay. */
export function fireFlash(s: GameState): Result {
  if (!active(s)) return fail('phase');
  if (fortOff(s)) return fail('disabled'); // mission: fort false
  const f = s.fort;
  if (!f || f.charge <= 0) return fail('invalid');
  if (f.flashCd > 0 || f.flashT >= 0) return fail('cooldown');
  f.charge = 0;
  f.flashT = FORT.flash.delay;
  const g = gate0(s);
  emit(s, { t: 'fort', k: 'flashCast', a: FORT.flash.delay, b: 0, x: g.x, z: g.z });
  return OK;
}

/**
 * mission: install Fortress Works at the start of a run (MissionDef.fortSeed, CAMPAIGN §4.3): `battery` wall-gun tiers
 * and `plating` plates (capped), silently (no event, no Oasite, no Solite). Creates s.fort when absent.
 */
export function seedFort(s: GameState, patch: { battery?: number; plating?: number }): void {
  const f = (s.fort ??= newFort());
  const b = FORT.battery;
  for (let i = 0; i < Math.max(0, Math.floor(patch.battery ?? 0)); i++) {
    const tier = ++f.battery;
    if (tier <= b.guns) f.gunCd[tier - 1] = (tier - 1) / (b.rate * b.guns); // staggered, as fortify does
  }
  if (patch.plating) f.plating = Math.min(platingCap(s), f.plating + Math.max(0, Math.floor(patch.plating)));
}

function landFlash(s: GameState, f: FortState): void {
  const F = FORT.flash;
  f.flashT = -1;
  f.flashCd = F.cooldown;
  f.flashes++;
  let hit = 0;
  let kills = 0;
  for (const e of s.enemies.slice()) {
    if (e.hp <= 0 || e.burrowed) continue;
    const def = ENEMIES[e.type];
    hit++;
    applyDamage(s, e, (def.boss ? F.bossFrac : F.frac) * (e.maxHp + e.maxShield), { src: 'flash', turretId: -1, armorPierce: 1, splash: true });
    if (e.hp <= 0) kills++;
    else applyStun(e, F.stun);
  }
  const g = gate0(s);
  emit(s, { t: 'fort', k: 'flash', a: kills, b: hit, x: g.x, z: g.z });
}

/** Step 6b (after turrets): flash cooldown / telegraph, wall guns. No-op without s.fort. */
export function updateFortress(s: GameState, dt: number): void {
  const f = s.fort;
  if (!f) return;
  if (f.flashCd > 0) f.flashCd = Math.max(0, f.flashCd - dt);
  if (f.flashT >= 0) {
    f.flashT -= dt;
    if (f.flashT <= 0) landFlash(s, f);
  }
  const n = Math.min(FORT.battery.guns, f.battery);
  if (n === 0) return;
  const b = FORT.battery;
  const gates = mapOf(s).gates;
  const r2 = b.range * b.range;
  for (let i = 0; i < n; i++) {
    f.gunCd[i] = (f.gunCd[i] ?? 0) - dt;
    if (f.gunCd[i]! > 0) continue;
    const g = gates[i % gates.length]!;
    let best: Enemy | null = null;
    let bestK = Infinity;
    for (const e of s.enemies) {
      if (!isTargetable(e) || dist2(g.x, g.z, e.x, e.z) > r2) continue;
      const k = laneOf(s, e.lane).length - e.dist;
      if (k < bestK || (k === bestK && best && e.id < best.id)) { best = e; bestK = k; }
    }
    if (!best) { f.gunCd[i] = 0; continue; } // ready, waiting for a target
    applyDamage(s, best, gunDamage(s), { src: 'fort', turretId: -1 });
    f.gunCd[i] = 1 / b.rate;
    emit(s, { t: 'fort', k: 'gun', a: i, b: best.id, x: best.x, z: best.z });
  }
}
