// Security hardening (Phase 2 integration): DOM text vs markup, profile slice validation, share-link and daily
// integrity. The DOM is a tiny fake that records every markup (innerHTML) assignment.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBus } from '../../src/app/bus';
import { dailyScorable } from '../../src/app/features/daily';
import { EXPORT_PREFIX, createProfile, fnv1a } from '../../src/app/profile';
import { dayOfIndex, dayIndex } from '../../src/app/rotation';
import { decode } from '../../src/app/runCode';
import { parseParams } from '../../src/app/params';
import { arsenalSlice } from '../../src/app/slices/arsenal';
import { dailySlice, type DailyData } from '../../src/app/slices/daily';
import { featsSlice } from '../../src/app/slices/feats';
import { lastRunSlice } from '../../src/app/slices/lastRun';
import { medalsSlice } from '../../src/app/slices/medals';
import { defineBests } from '../../src/app/features/bests';
import { resetStorageForTests } from '../../src/app/storage';
import { currentStreak, dropFuture, recordDaily } from '../../src/app/streak';
import { MemoryStorage, installStorage, removeStorage } from './fakeStorage';

// ---- fake DOM --------------------------------------------------------------
const markup: string[] = [];
class FakeEl {
  className = '';
  attrs: Record<string, string> = {};
  children: FakeEl[] = [];
  text = '';
  style: Record<string, string> = {};
  classList = { toggle: () => {}, add: () => {}, remove: () => {} };
  constructor(readonly tagName: string) {}
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener() {}
  append(...n: (FakeEl | string)[]) { for (const c of n) if (typeof c !== 'string') this.children.push(c); }
  appendChild(c: FakeEl) { this.children.push(c); return c; }
  replaceChildren(...n: FakeEl[]) { this.children = [...n]; }
  set textContent(v: string) { this.text = v; this.children = []; }
  get textContent(): string { return this.text + this.children.map((c) => c.textContent).join(''); }
  set innerHTML(v: string) { markup.push(v); }
  /** Every element in this subtree (including the root). */
  all(): FakeEl[] { return [this, ...this.children.flatMap((c) => c.all())]; }
}
const XSS = '<img src=x onerror="window.__pwned=1">';

beforeEach(() => {
  markup.length = 0;
  vi.stubGlobal('document', { createElement: (t: string) => new FakeEl(t), createTextNode: (t: string) => ({ t }) });
  installStorage(new MemoryStorage());
  resetStorageForTests();
});
afterEach(() => {
  vi.unstubAllGlobals();
  removeStorage();
  resetStorageForTests();
});

describe('el() is text-only', () => {
  it('a hostile string becomes text, never markup', async () => {
    const { el, esc } = await import('../../src/ui/dom');
    const n = el('span', {}, XSS) as unknown as FakeEl;
    expect(n.textContent).toBe(XSS);
    expect(markup).toEqual([]);
    expect(esc(XSS)).not.toMatch(/[<>"]/);
  });

  it('daily panel and challenge chip render hostile profile / link data as text', async () => {
    const { DailyPanel, ChallengeChip } = await import('../../src/ui/daily');
    const day = dayOfIndex(10);
    const panel = new DailyPanel(() => {});
    panel.render({ day, mutators: ['swarm'], streak: 1, history: { [day]: { score: 5, grade: XSS, scored: true, code: XSS } } });
    const chip = new ChallengeChip({ length: 'skirmish', difficulty: 'veteran', mutators: [], target: 1 });
    const tree = [...(panel.root as unknown as FakeEl).all(), ...(chip.root as unknown as FakeEl).all()];
    expect(tree.some((e) => e.tagName === 'img')).toBe(false);
    expect(markup.join('')).not.toContain('onerror');
    expect((panel.root as unknown as FakeEl).textContent).toContain(XSS); // shown literally
  });
});

// ---- profile validation ------------------------------------------------------
const b64url = (s: string) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const codeOf = (slices: Record<string, unknown>) => {
  const doc = { v: 1, slices: Object.fromEntries(Object.entries(slices).map(([k, d]) => [k, { v: 1, d }])) };
  const body = b64url(JSON.stringify(doc));
  return `${EXPORT_PREFIX}.${body}.${fnv1a(body)}`;
};

describe('profile slices are validated on import', () => {
  it('a malicious import code is neutralised', () => {
    const p = createProfile({ bus: createBus() });
    const daily = dailySlice(p); const arsenal = arsenalSlice(p); const feats = featsSlice(p);
    const last = lastRunSlice(p); const medals = medalsSlice(p); const bests = defineBests({ profile: p });
    const res = p.importCode(codeOf({
      daily: { history: { '2027-01-01': { score: 1e400, grade: XSS, scored: true, code: XSS }, [XSS]: { score: 1 }, '2027-02-30': { score: 1 } }, streak: 'x', best: -5, lastScored: XSS, graceUsed: 3 },
      arsenal: { cores: 'NaN', earned: Infinity, perks: ['veins', XSS, 'veins'], equipped: ['breech', 'veins'], slots: 99, unlocked: [XSS, 'glass'], palette: XSS },
      feats: { unlocked: { [XSS]: 1, first_win: 'x', ok: 3 }, progress: { n: NaN } },
      lastRun: { map: XSS, length: 'siege', difficulty: 7, mutators: [XSS, 'glass'] },
      medals: { cells: { 'scar:siege:veteran': XSS, 'scar:skirmish:recruit': 'win', [XSS]: 'win' } },
      bests: { k: { score: 10, grade: XSS, wave: '<b>', at: null } },
    }));
    expect(res).toEqual({ ok: true });
    const d = daily.get();
    expect(Object.keys(d.history)).toEqual([]); // 1e400 → Infinity in JSON is null: dropped, bad keys dropped
    expect(d).toMatchObject({ streak: 0, best: 0, lastScored: null, graceUsed: null });
    expect(arsenal.get()).toEqual({ cores: 0, earned: 0, perks: ['veins'], equipped: ['veins'], slots: 3, unlocked: ['glass'], palette: 'default' });
    expect(feats.get()).toEqual({ unlocked: { ok: 3 }, progress: {} });
    expect(last.get()).toEqual({ map: 'scar', length: 'siege', difficulty: 'veteran', mutators: ['glass'] });
    expect(medals.get()).toEqual({ cells: { 'scar:skirmish:recruit': 'win' } });
    expect(bests.get()).toEqual({ k: { score: 10, grade: 'D', wave: 0, at: 0 } });
  });

  it('valid data survives untouched', () => {
    const p = createProfile({ bus: createBus() });
    const daily = dailySlice(p);
    const good: DailyData = { history: { '2027-01-01': { score: 123, grade: 'A', scored: true, code: 'AQAB' } }, streak: 2, best: 4, lastScored: '2027-01-01', graceUsed: null };
    p.importCode(codeOf({ daily: good }));
    expect(daily.get()).toEqual(good);
  });

  it('a malformed stored slice is cleaned on load', () => {
    const ls = new MemoryStorage();
    installStorage(ls);
    resetStorageForTests();
    ls.setItem('sunscar.profile.v1', JSON.stringify({ v: 1, slices: { arsenal: { v: 1, d: { cores: -50, perks: 'all' } } } }));
    const p = createProfile({ bus: createBus() });
    expect(arsenalSlice(p).get()).toMatchObject({ cores: 0, perks: [], slots: 1 });
  });
});

// ---- share links ---------------------------------------------------------------
describe('?c= and URL params', () => {
  it('a hostile ?c= payload is rejected before decode', () => {
    const p = parseParams(`?c=${encodeURIComponent(XSS)}&daily=${encodeURIComponent(XSS)}&map=${encodeURIComponent(XSS)}`);
    expect(p).toMatchObject({ code: null, daily: null, map: null });
    expect(decode(XSS)).toBeNull();
    expect(decode('AAAAAAAAAAAA')).toBeNull(); // wrong version byte
  });
});

// ---- daily integrity -----------------------------------------------------------
describe('daily integrity', () => {
  const today = '2027-01-01';
  const future = dayOfIndex(dayIndex(today) + 3);
  const past = dayOfIndex(dayIndex(today) - 3);
  const p = (daily: string | null, test = false) => ({ daily, test, debug: false });

  it('a ?daily= link only scores for today', () => {
    expect(dailyScorable(today, today, p(null))).toBe(true);
    expect(dailyScorable(today, today, p(today))).toBe(true);
    expect(dailyScorable(future, today, p(future))).toBe(false);
    expect(dailyScorable(past, today, p(past))).toBe(false);
    expect(dailyScorable(future, today, p(null))).toBe(false); // e.g. a stored run from a forged day
    expect(dailyScorable(past, today, p(null))).toBe(true); // a resumed daily counts for its own day
  });
  it('?test / ?debug may force any day', () => {
    expect(dailyScorable(future, today, p(future, true))).toBe(true);
    expect(dailyScorable(future, today, { daily: future, test: false, debug: true })).toBe(true);
  });
  it('future records and a future lastScored are dropped', () => {
    const d: DailyData = { history: {}, streak: 0, best: 0, lastScored: null, graceUsed: null };
    recordDaily(d, past, { score: 1, grade: 'C', code: '' });
    for (let i = 1; i <= 5; i++) recordDaily(d, dayOfIndex(dayIndex(today) + i), { score: 9, grade: 'S', code: '' });
    d.graceUsed = future;
    expect(currentStreak(d, today)).toBe(0); // lastScored after today never counts
    expect(dropFuture(d, today)).toBe(true);
    expect(Object.keys(d.history)).toEqual([past]);
    expect(d).toMatchObject({ lastScored: past, streak: 1, graceUsed: null });
    expect(recordDaily(d, today, { score: 2, grade: 'C', code: '' })).toBe(true);
    expect(dropFuture(d, today)).toBe(false);
  });
});
