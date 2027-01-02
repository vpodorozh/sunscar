// P4-E: every locale carries every message, with the same placeholders, and the English catalogue still matches the
// sim data it mirrors (the data files keep their English names; the UI looks them up by id).
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sanitizeLocale } from '../../src/app/slices/locale';
import { BOONS, BOON_IDS } from '../../src/sim/data/boons';
import { ENEMIES } from '../../src/sim/data/enemies';
import { FEATS } from '../../src/sim/data/feats';
import { DIFFICULTIES, LENGTHS } from '../../src/sim/data/modes';
import { MUTATORS } from '../../src/sim/data/mutators';
import { OP_RULES } from '../../src/sim/data/operations';
import { PERKS } from '../../src/sim/data/perks';
import { TURRETS } from '../../src/sim/data/turrets';
import { COMBO_CALLOUTS } from '../../src/sim/constants';
import { getMap, isMapRegistered } from '../../src/sim/map';
import { GEN_LABEL, genCode } from '../../src/sim/mapgen';
import { mapName } from '../../src/ui/names';
import { MAP_IDS } from '../../src/sim/ids';
import { LOCALES, formatNumber, loadCatalog, resolveLocale, setLocale, t, td, type Catalog, type Locale } from '../../src/ui/i18n';
import { en, type MsgId } from '../../src/ui/locales/en';
import { formatScore } from '../../src/ui/scoreCard';

const ids = Object.keys(en) as MsgId[];
const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();

const CATALOGS = {} as Record<Locale, Catalog>;
beforeAll(async () => { for (const l of LOCALES) CATALOGS[l] = await loadCatalog(l); });
afterEach(() => setLocale('en'));

describe('catalogues', () => {
  it.each(LOCALES)('%s has every key, non-empty, with the same placeholders', (l) => {
    const c = CATALOGS[l];
    expect(Object.keys(c).sort()).toEqual([...ids].sort());
    expect(ids.filter((id) => !c[id].trim() || holes(c[id]) !== holes(en[id]))).toEqual([]);
  });

  it('every catalogue is a distinct lazy chunk (not the English fallback)', () => {
    for (const l of LOCALES) if (l !== 'en') expect(CATALOGS[l], l).not.toBe(CATALOGS.en);
  });

  it('no message carries markup (some are placed into trusted templates)', () => {
    for (const l of LOCALES) expect(ids.filter((id) => /[<>&"]/.test(CATALOGS[l][id]))).toEqual([]);
  });

  it('English mirrors the sim data names', () => {
    const want: Record<string, string> = {};
    for (const [k, d] of Object.entries(TURRETS)) {
      want[`turret.${k}.name`] = d.name;
      want[`turret.${k}.a`] = d.branchNames.A;
      want[`turret.${k}.b`] = d.branchNames.B;
      if (d.branchBlurb) { want[`turret.${k}.aBlurb`] = d.branchBlurb.A!; want[`turret.${k}.bBlurb`] = d.branchBlurb.B!; }
    }
    for (const [k, d] of Object.entries(ENEMIES)) want[`enemy.${k}`] = d.name;
    // Generated maps (P4-F) are named in the UI from the seed: 'UNCHARTED' is the sim's name prefix (GEN_LABEL).
    // CAMPAIGN: a reward map not registered yet (packages C / D add it) has no MapDef to mirror; its catalogue name is checked below
    for (const id of MAP_IDS) if (id === 'gen' || isMapRegistered(id)) want[`map.${id}`] = id === 'gen' ? GEN_LABEL : getMap(id).name;
    for (const id of BOON_IDS) { want[`boon.${id}.name`] = BOONS[id].name; if (id !== 'warchest') want[`boon.${id}.line`] = BOONS[id].line; }
    for (const f of FEATS) { want[`feat.${f.id}.name`] = f.name; want[`feat.${f.id}.desc`] = f.desc; }
    for (const [k, d] of Object.entries(PERKS)) { want[`perk.${k}.name`] = d.name; want[`perk.${k}.desc`] = d.effect; }
    for (const [k, d] of Object.entries(MUTATORS)) want[`mutator.${k}`] = d.name;
    for (const [k, d] of Object.entries(OP_RULES)) { want[`oprule.${k}.name`] = d.name; want[`oprule.${k}.effect`] = d.effect; }
    for (const [k, d] of Object.entries(LENGTHS)) want[`length.${k}`] = d.name;
    for (const [k, d] of Object.entries(DIFFICULTIES)) want[`difficulty.${k}`] = d.name;
    for (const c of Object.values(COMBO_CALLOUTS)) want[`callout.${c}`] = c;
    const have = en as Record<string, string>;
    expect(Object.fromEntries(Object.keys(want).map((k) => [k, have[k]]))).toEqual(want);
  });

  it('CAMPAIGN: reward-map names (the MapDefs of packages C / D must match them)', () => {
    expect([en['map.mirror'], en['map.terraces'], en['map.veinfall']]).toEqual(['MIRROR FLATS', 'EMERALD TERRACES', 'VEINFALL']);
    for (const id of ['mirror', 'terraces', 'veinfall'] as const) if (isMapRegistered(id)) expect(getMap(id).name).toBe(en[`map.${id}`]);
  });
});

describe('locale choice', () => {
  it('settings, then portal, then browser languages, then English', () => {
    expect(resolveLocale('ja', 'de-DE', ['fr'])).toBe('ja');
    expect(resolveLocale('auto', 'de-DE', ['fr'])).toBe('de');
    expect(resolveLocale('auto', null, ['ru-RU', 'uk-UA'])).toBe('uk');
    expect(resolveLocale('auto', undefined, ['pt-PT'])).toBe('pt');
    expect(resolveLocale('auto', null, ['zh-CN'])).toBe('en');
  });

  it('a damaged stored slice falls back to English; AUTO is kept when chosen', () => {
    expect(sanitizeLocale({ pref: '<x>', portal: 7 })).toEqual({ pref: 'en', portal: null });
    expect(sanitizeLocale({ pref: 'auto' })).toEqual({ pref: 'auto', portal: null });
    expect(sanitizeLocale({ pref: 'pl', portal: 'tr' })).toEqual({ pref: 'pl', portal: 'tr' });
  });
});

describe('formatting', () => {
  it('fills placeholders and falls back to data text for unknown ids', () => {
    expect(t('callout.wave', { n: 3 })).toBe('WAVE 3');
    setLocale('de');
    expect(t('callout.wave', { n: 3 })).toBe('WELLE 3');
    expect(td('map.gen', 'UNCHARTED')).toBe('UNKARTIERT');
    expect(td('map.nowhere', 'NOWHERE')).toBe('NOWHERE');
    expect(mapName('gen', 12345)).toBe(`UNKARTIERT ${genCode(12345)}`);
    expect(mapName('gen', undefined, true)).toBe('UNKARTIERT');
    expect(mapName('scar', undefined, true)).toBe('NARBE');
    expect(t('map.gen.code', { code: '3F9A' })).toBe('UNKARTIERT 3F9A');
    expect(td('toString', 'x')).toBe('x');
  });

  it('groups numbers per locale', () => {
    expect(formatScore(48210)).toBe('48\u202F210');
    setLocale('de');
    expect(formatScore(48210)).toBe('48.210');
    expect(formatNumber(1.5)).toBe('1,5');
  });
});
