// P2-C Arsenal ledger: purchases deduct, insufficient Cores fail, slots, equip / unequip within slots, unlocks,
// palettes, earn rules, sanitising a damaged ledger, and the feature helper canBuySomething.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activePerks, buyPerk, buySlot, buyUnlock, EARN, equip, MAX_SLOTS, medalCores, MUTATOR_PRICE, nextSlotPrice, perkPrice,
  runCores, sanitizeArsenal, setPalette, SLOT_PRICES, UNLOCKS, unequip,
} from '../../src/app/arsenal';
import { createBus } from '../../src/app/bus';
import { canBuySomething } from '../../src/app/features/arsenal';
import { createProfile } from '../../src/app/profile';
import { arsenalSlice, grantCores } from '../../src/app/slices/arsenal';
import { resetStorageForTests } from '../../src/app/storage';
import { FX_PALETTES } from '../../src/render/palette';
import { PERKS } from '../../src/sim/data/perks';
import { MemoryStorage, installStorage, removeStorage } from './fakeStorage';

beforeEach(() => { installStorage(new MemoryStorage()); resetStorageForTests(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); removeStorage(); });

const setup = (cores = 0) => {
  const bus = createBus();
  const p = createProfile({ bus });
  if (cores) grantCores(p, bus, cores, 'test');
  return { bus, p, get: () => arsenalSlice(p).get() };
};

describe('perks', () => {
  it('buying deducts the price, auto-equips into a free slot and emits cores_changed + unlock', () => {
    const { bus, p, get } = setup(100);
    expect(buyPerk(p, bus, 'veins')).toEqual({ ok: true });
    expect(get()).toMatchObject({ cores: 100 - perkPrice('veins'), perks: ['veins'], equipped: ['veins'] });
    const ev = bus.recent();
    expect(ev).toContainEqual({ e: 'cores_changed', delta: -perkPrice('veins'), total: 100 - perkPrice('veins'), reason: 'purchase' });
    expect(ev).toContainEqual({ e: 'unlock', id: 'veins' });
  });

  it('insufficient Cores fail and change nothing; owned perks cannot be bought twice', () => {
    const { bus, p, get } = setup(PERKS.optics.price - 1);
    expect(buyPerk(p, bus, 'optics')).toEqual({ ok: false, reason: 'cores' });
    expect(get().perks).toEqual([]);
    grantCores(p, bus, 1, 'test');
    expect(buyPerk(p, bus, 'optics').ok).toBe(true);
    grantCores(p, bus, 500, 'test');
    expect(buyPerk(p, bus, 'optics')).toEqual({ ok: false, reason: 'owned' });
  });

  it('second perk is bought but not equipped while only one slot exists', () => {
    const { bus, p, get } = setup(500);
    buyPerk(p, bus, 'veins');
    buyPerk(p, bus, 'walls');
    expect(get().equipped).toEqual(['veins']);
    expect(equip(p, 'walls')).toEqual({ ok: false, reason: 'slots' });
  });

  it('equip / unequip within slots; unknown or not-owned perks refused', () => {
    const { bus, p, get } = setup(1000);
    buyPerk(p, bus, 'veins');
    buyPerk(p, bus, 'walls');
    expect(equip(p, 'optics')).toEqual({ ok: false, reason: 'locked' });
    expect(equip(p, 'veins')).toEqual({ ok: false, reason: 'equipped' });
    expect(unequip(p, 'veins').ok).toBe(true);
    expect(equip(p, 'walls').ok).toBe(true);
    expect(get().equipped).toEqual(['walls']);
    expect(unequip(p, 'veins')).toEqual({ ok: false, reason: 'unknown' });
  });
});

describe('slots', () => {
  it('slot 1 free, then the listed prices, then max', () => {
    const { bus, p, get } = setup(SLOT_PRICES[1] + SLOT_PRICES[2]);
    expect(SLOT_PRICES[0]).toBe(0);
    expect(get().slots).toBe(1);
    expect(nextSlotPrice(get())).toBe(SLOT_PRICES[1]);
    expect(buySlot(p, bus).ok).toBe(true);
    expect(get()).toMatchObject({ slots: 2, cores: SLOT_PRICES[2] });
    expect(buySlot(p, bus).ok).toBe(true);
    expect(get()).toMatchObject({ slots: MAX_SLOTS, cores: 0 });
    expect(buySlot(p, bus)).toEqual({ ok: false, reason: 'max' });
  });

  it('slot purchase refused when short', () => {
    const { bus, p, get } = setup(SLOT_PRICES[1] - 1);
    expect(buySlot(p, bus)).toEqual({ ok: false, reason: 'cores' });
    expect(get().slots).toBe(1);
  });

  it('three slots hold three perks', () => {
    const { bus, p, get } = setup(5000);
    buySlot(p, bus); buySlot(p, bus);
    for (const id of ['veins', 'walls', 'optics', 'bounty'] as const) buyPerk(p, bus, id);
    expect(get().equipped).toEqual(['veins', 'walls', 'optics']);
    expect(activePerks(get())).toEqual(['veins', 'walls', 'optics']);
  });
});

describe('unlocks and palettes', () => {
  it('mutator unlock costs MUTATOR_PRICE; free mutators are already owned', () => {
    const { bus, p, get } = setup(MUTATOR_PRICE);
    expect(buyUnlock(p, bus, 'swarm')).toEqual({ ok: false, reason: 'owned' });
    expect(buyUnlock(p, bus, 'glass').ok).toBe(true);
    expect(get()).toMatchObject({ cores: 0, unlocked: ['glass'] });
    expect(buyUnlock(p, bus, 'ironclad')).toEqual({ ok: false, reason: 'cores' });
    expect(buyUnlock(p, bus, 'nope')).toEqual({ ok: false, reason: 'unknown' });
  });

  it('palettes: 6 paid at 50–100, default free, 2 granted (CAMPAIGN); select only when owned', () => {
    const paid = Object.values(UNLOCKS).filter((u) => u.kind === 'palette' && !u.free && !u.granted);
    expect(paid).toHaveLength(6);
    expect(Object.values(UNLOCKS).filter((u) => u.kind === 'palette' && u.granted).map((u) => u.id)).toEqual(['verdant', 'solstice']);
    for (const u of paid) { expect(u.price).toBeGreaterThanOrEqual(50); expect(u.price).toBeLessThanOrEqual(100); }
    const { bus, p, get } = setup(FX_PALETTES.cobalt.price);
    expect(setPalette(p, 'cobalt')).toEqual({ ok: false, reason: 'locked' });
    expect(buyUnlock(p, bus, 'cobalt').ok).toBe(true);
    expect(setPalette(p, 'cobalt').ok).toBe(true);
    expect(get().palette).toBe('cobalt');
    expect(setPalette(p, 'default').ok).toBe(true);
  });
});

describe('earn rules', () => {
  it('run Cores: floor(score / runPer), capped', () => {
    expect(runCores(0)).toBe(0);
    expect(runCores(EARN.runPer - 1)).toBe(0);
    expect(runCores(EARN.runPer * 3 + 7)).toBe(3);
    expect(runCores(EARN.runPer * 1000)).toBe(EARN.runCap);
    expect(runCores(Number.NaN)).toBe(0);
  });

  it('medal Cores: win pays once, flawless tops up, never twice', () => {
    expect(medalCores('win', 0)).toBe(EARN.medalWin);
    expect(medalCores('flawless', 0)).toBe(EARN.medalWin + EARN.medalFlawless);
    expect(medalCores('flawless', EARN.medalWin)).toBe(EARN.medalFlawless);
    expect(medalCores('win', EARN.medalWin)).toBe(0);
    expect(medalCores('flawless', EARN.medalWin + EARN.medalFlawless)).toBe(0);
  });

  it('feat Cores rise with tier', () => {
    expect(EARN.feat[1]).toBeLessThan(EARN.feat[2]);
    expect(EARN.feat[2]).toBeLessThan(EARN.feat[3]);
  });
});

describe('ledger hygiene', () => {
  it('sanitizeArsenal repairs damaged data', () => {
    const d = sanitizeArsenal({ cores: -5, earned: 'x', perks: ['veins', 'veins', 'bogus'], equipped: ['veins', 'walls', 'veins'], slots: 9, unlocked: ['glass', 3], palette: 'cobalt' });
    expect(d).toEqual({ cores: 0, earned: 0, perks: ['veins'], equipped: ['veins'], slots: MAX_SLOTS, unlocked: ['glass'], palette: 'default' });
    expect(sanitizeArsenal(null)).toEqual({ cores: 0, earned: 0, perks: [], equipped: [], slots: 1, unlocked: [], palette: 'default' });
  });

  it('canBuySomething follows the balance', () => {
    const { bus, p, get } = setup();
    expect(canBuySomething(get())).toBe(false);
    grantCores(p, bus, MUTATOR_PRICE, 'test');
    expect(canBuySomething(get())).toBe(true);
  });

  it('ledger survives a reload of the profile', () => {
    const { bus, p } = setup(200);
    buyPerk(p, bus, 'walls');
    p.flush();
    const q = createProfile({ bus: createBus() });
    expect(arsenalSlice(q).get()).toMatchObject({ cores: 200 - perkPrice('walls'), perks: ['walls'], equipped: ['walls'] });
  });
});
