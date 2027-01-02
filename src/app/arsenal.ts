// Arsenal ledger (roadmap 2.3, PHASE2 §C.2–C.3, DESIGN §18): Core prices and earn rules, perk purchase / equip,
// slot purchase, unlock purchase (mutators, cosmetic palettes; phase 3 appends turrets and maps). Pure functions over
// the `arsenal` slice; every Core movement goes through grantCores (emits `cores_changed`).
import { PERK_SLOT_CAP, PERKS } from '../sim/data/perks';
import { TURRETS } from '../sim/data/turrets';
import { isMapId, isPerkId, MUTATOR_IDS, PERK_IDS } from '../sim/ids';
import { getMap, isMapRegistered } from '../sim/map';
import type { MutatorId, PerkId } from '../sim/types';
import { FX_PALETTES, PALETTE_IDS, type PaletteId } from '../render/palette';
import type { AppBus, Medal } from './bus';
import type { Profile } from './profile';
import { arsenalSlice, grantCores, type ArsenalData } from './slices/arsenal';

/** Price of slot n (index 0 = slot 1, free). */
export const SLOT_PRICES = [0, 150, 300] as const;
export const MAX_SLOTS = PERK_SLOT_CAP;

/** Mutators playable without buying them. */
export const FREE_MUTATORS: readonly MutatorId[] = ['swarm', 'blackout'];
export const MUTATOR_PRICE = 40;

/** Core earn rates. */
export const EARN = {
  /** Run end: min(runCap, floor(score / runPer)). */
  runPer: 2500,
  runCap: 20,
  /** First medal per cell: win, then + flawless on top. */
  medalWin: 15,
  medalFlawless: 15,
  /** Feat reward by tier. */
  feat: { 1: 5, 2: 10, 3: 20 } as Record<1 | 2 | 3, number>,
} as const;

export type UnlockKind = 'mutator' | 'palette' | 'turret' | 'map';
/** `granted` (CAMPAIGN §3.5): earned in the campaign, never sold or listed (buyUnlock refuses; grantUnlock adds). */
export interface UnlockDef { id: string; kind: UnlockKind; price: number; free: boolean; granted?: boolean }

/** Phase-3 content prices (PHASE2 §C.2): turrets 200, maps 150. */
export const TURRET_UNLOCK_PRICE = 200;
export const MAP_UNLOCK_PRICE = 150;
/** MAPS2 §6: per-map prices (Mirage Hollow is free: not in CONTENT_UNLOCKS). Absent = MAP_UNLOCK_PRICE. */
export const MAP_PRICES: Readonly<Record<string, number>> = { glasspan: 150, twinmaw: 150, wadi: 200, nightbloom: 250 };
/** Phase-3 content behind the Arsenal (P3-0). Listed / buyable only once the content is available (contentListed). */
export const CONTENT_UNLOCKS = {
  turrets: ['rail', 'mine'] as const,
  maps: ['glasspan', 'twinmaw', 'wadi', 'nightbloom'] as const,
};

/** CAMPAIGN §3.5: the three reward maps, granted by winning mission 9 (never for sale). */
export const CAMPAIGN_MAPS = ['mirror', 'terraces', 'veinfall'] as const;

/** Every buyable unlock. Perks are separate (PERKS). */
export const UNLOCKS: Readonly<Record<string, UnlockDef>> = Object.fromEntries([
  ...MUTATOR_IDS.map((id): [string, UnlockDef] => [id, { id, kind: 'mutator', price: MUTATOR_PRICE, free: FREE_MUTATORS.includes(id) }]),
  ...PALETTE_IDS.map((id): [string, UnlockDef] => [id, FX_PALETTES[id].granted
    ? { id, kind: 'palette', price: 0, free: false, granted: true }
    : { id, kind: 'palette', price: FX_PALETTES[id].price, free: FX_PALETTES[id].price === 0 }]),
  ...CONTENT_UNLOCKS.turrets.map((id): [string, UnlockDef] => [id, { id, kind: 'turret', price: TURRET_UNLOCK_PRICE, free: false }]),
  ...CONTENT_UNLOCKS.maps.map((id): [string, UnlockDef] => [id, { id, kind: 'map', price: MAP_PRICES[id] ?? MAP_UNLOCK_PRICE, free: false }]),
  ...CAMPAIGN_MAPS.map((id): [string, UnlockDef] => [id, { id, kind: 'map', price: 0, free: false, granted: true }]),
]);

/**
 * Is an unlock offered in the Arsenal? Mutators and palettes always; a phase-3 turret once its def is `available`,
 * a phase-3 map once it is registered (so nobody can buy content that is not in the build yet).
 */
export function contentListed(u: UnlockDef): boolean {
  if (u.granted) return false; // CAMPAIGN §3.5: campaign rewards are never listed or sold
  if (u.kind === 'turret') return TURRETS[u.id as keyof typeof TURRETS]?.available === true;
  if (u.kind === 'map') return isMapId(u.id) && isMapRegistered(u.id);
  return true;
}

/** Phase-3 content the Arsenal lists (available only), turrets first. */
export function listedContent(): { id: string; kind: 'turret' | 'map'; name: string; price: number }[] {
  return Object.values(UNLOCKS)
    .filter((u): u is UnlockDef & { kind: 'turret' | 'map' } => (u.kind === 'turret' || u.kind === 'map') && contentListed(u))
    .map((u) => ({
      id: u.id, kind: u.kind, price: u.price,
      name: u.kind === 'turret' ? TURRETS[u.id as keyof typeof TURRETS].name : getMap(u.id as Parameters<typeof getMap>[0]).name,
    }));
}

export type Fail = 'unknown' | 'owned' | 'cores' | 'locked' | 'slots' | 'max' | 'equipped';
export type ArsenalResult = { ok: true } | { ok: false; reason: Fail };
const fail = (reason: Fail): ArsenalResult => ({ ok: false, reason });
const OK: ArsenalResult = { ok: true };

export const runCores = (score: number): number =>
  Number.isFinite(score) && score > 0 ? Math.min(EARN.runCap, Math.floor(score / EARN.runPer)) : 0;

/** Cores still owed for a cell's medal, given what that cell already paid. */
export function medalCores(medal: Medal, alreadyPaid: number): number {
  const total = EARN.medalWin + (medal === 'flawless' ? EARN.medalFlawless : 0);
  return Math.max(0, total - Math.max(0, alreadyPaid));
}

export const perkPrice = (id: PerkId): number => PERKS[id].price;

/** Price of the next slot, or null when all are owned. */
export function nextSlotPrice(d: Readonly<ArsenalData>): number | null {
  return d.slots >= MAX_SLOTS ? null : SLOT_PRICES[d.slots]!;
}

/** Is an unlockable available in this ledger? Unknown ids are available (nothing gates them yet). */
export function unlockedIn(d: Readonly<ArsenalData>, id: string): boolean {
  if (isPerkId(id)) return d.perks.includes(id);
  const u = UNLOCKS[id];
  if (!u) return true;
  return u.free || d.unlocked.includes(id);
}

/** Spend `price` and run `apply` in one step; false when the balance is short. */
function spend(profile: Profile, bus: AppBus, price: number, apply: (d: ArsenalData) => void): boolean {
  if (price > 0 && !grantCores(profile, bus, -price, 'purchase')) return false;
  arsenalSlice(profile).update(apply);
  return true;
}

/** Buy a perk; it is equipped at once when a slot is free. */
export function buyPerk(profile: Profile, bus: AppBus, id: PerkId): ArsenalResult {
  if (!isPerkId(id)) return fail('unknown');
  const d = arsenalSlice(profile).get();
  if (d.perks.includes(id)) return fail('owned');
  if (d.cores < perkPrice(id)) return fail('cores');
  spend(profile, bus, perkPrice(id), (a) => {
    a.perks.push(id);
    if (a.equipped.length < a.slots) a.equipped.push(id);
  });
  bus.emit({ e: 'unlock', id });
  return OK;
}

export function buySlot(profile: Profile, bus: AppBus): ArsenalResult {
  const d = arsenalSlice(profile).get();
  const price = nextSlotPrice(d);
  if (price === null) return fail('max');
  if (d.cores < price) return fail('cores');
  spend(profile, bus, price, (a) => { a.slots = Math.min(MAX_SLOTS, a.slots + 1); });
  bus.emit({ e: 'unlock', id: `slot${d.slots + 1}` });
  return OK;
}

export function equip(profile: Profile, id: PerkId): ArsenalResult {
  const d = arsenalSlice(profile).get();
  if (!isPerkId(id)) return fail('unknown');
  if (!d.perks.includes(id)) return fail('locked');
  if (d.equipped.includes(id)) return fail('equipped');
  if (d.equipped.length >= d.slots) return fail('slots');
  arsenalSlice(profile).update((a) => { a.equipped.push(id); });
  return OK;
}

export function unequip(profile: Profile, id: PerkId): ArsenalResult {
  if (!arsenalSlice(profile).get().equipped.includes(id)) return fail('unknown');
  arsenalSlice(profile).update((a) => { a.equipped = a.equipped.filter((p) => p !== id); });
  return OK;
}

/** Buy a mutator / palette unlock. */
export function buyUnlock(profile: Profile, bus: AppBus, id: string): ArsenalResult {
  const u = UNLOCKS[id];
  if (!u || !contentListed(u)) return fail('unknown');
  const d = arsenalSlice(profile).get();
  if (unlockedIn(d, id)) return fail('owned');
  if (d.cores < u.price) return fail('cores');
  spend(profile, bus, u.price, (a) => { a.unlocked.push(id); });
  bus.emit({ e: 'unlock', id });
  return OK;
}

/**
 * CAMPAIGN §3.5: add a granted (campaign-reward) unlock to the ledger, free. 'unknown' for an id that is not granted,
 * 'owned' when it is already there (idempotent: boot repair and reward paths may call it again).
 */
export function grantUnlock(profile: Profile, bus: AppBus, id: string): ArsenalResult {
  const u = UNLOCKS[id];
  if (!u?.granted) return fail('unknown');
  if (arsenalSlice(profile).get().unlocked.includes(id)) return fail('owned');
  arsenalSlice(profile).update((a) => { a.unlocked.push(id); });
  bus.emit({ e: 'unlock', id });
  return OK;
}

/** Select an owned cosmetic palette. */
export function setPalette(profile: Profile, id: PaletteId): ArsenalResult {
  if (!(PALETTE_IDS as readonly string[]).includes(id)) return fail('unknown');
  const d = arsenalSlice(profile).get();
  if (!unlockedIn(d, id)) return fail('locked');
  if (d.palette !== id) arsenalSlice(profile).update((a) => { a.palette = id; });
  return OK;
}

/** Equipped perks that are owned, known and within the slot count, in slot order (what the run layer receives). */
export function activePerks(d: Readonly<ArsenalData>): PerkId[] {
  const out: PerkId[] = [];
  for (const id of d.equipped) if (isPerkId(id) && d.perks.includes(id) && !out.includes(id) && out.length < d.slots) out.push(id);
  return out;
}

/** Repair a stored ledger (same version, damaged data): drop unknown ids and out-of-range numbers. */
export function sanitizeArsenal(v: unknown): ArsenalData {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  const int = (x: unknown, min: number, max: number, dflt: number) =>
    (typeof x === 'number' && Number.isInteger(x) ? Math.min(max, Math.max(min, x)) : dflt);
  const ids = <T extends string>(x: unknown, ok: (s: unknown) => s is T): T[] =>
    (Array.isArray(x) ? [...new Set(x.filter(ok))] : []);
  const perks = ids(o.perks, isPerkId);
  const slots = int(o.slots, 1, MAX_SLOTS, 1);
  const d: ArsenalData = {
    cores: int(o.cores, 0, Number.MAX_SAFE_INTEGER, 0),
    earned: int(o.earned, 0, Number.MAX_SAFE_INTEGER, 0),
    perks,
    equipped: [],
    slots,
    unlocked: ids(o.unlocked, (s): s is string => typeof s === 'string'),
    palette: typeof o.palette === 'string' && (PALETTE_IDS as readonly string[]).includes(o.palette) ? o.palette : 'default',
  };
  d.equipped = activePerks({ ...d, equipped: ids(o.equipped, isPerkId) });
  if (!unlockedIn(d, d.palette)) d.palette = 'default';
  return d;
}

/** Ordered lists for the UI. */
export const PERK_ORDER: readonly PerkId[] = [...PERK_IDS].sort((a, b) => PERKS[a].price - PERKS[b].price);
export const MUTATOR_ORDER: readonly MutatorId[] = [...MUTATOR_IDS];
