// Fortress Works panel (FORTRESS §3): one FORGE button and five cards, numbers first. Built once; each frame only
// text nodes and classes change (hold-to-forge keeps pressing the same element). Desktop / Deck: a floating panel
// above the ability block; phones: a bottom sheet (portrait) or a right-hand sheet (landscape), see css/fortress.css.
import { FORT, FORT_TRACKS, type FortTrack } from '../sim/data/fortress';
import { forgePrice, fortRank, platingCap, trackCost, trackMult } from '../sim/fortress';
import type { GameState } from '../sim/types';
import { el, elHtml, retrigger, Text } from './dom';
import { FORT_GLYPH, FORT_ICON } from './fortressIcons';
import { t } from './i18n';
import { GLYPH } from './icons';
import './css/fortress.css';

export type CardState = 'ok' | 'short' | 'locked' | 'full' | 'ready' | 'off';

interface Card {
  btn: HTMLButtonElement;
  tier: Text; line: HTMLElement; price: Text;
  key: string;
}

const pct = (m: number) => Math.round((m - 1) * 100);

/** What a card shows and whether a tap buys / fires (pure; unit-testable). */
export interface CardView { state: CardState; tier: string; line: string; lineHtml?: string; price: string; title: string }

export function cardView(s: GameState, track: FortTrack): CardView {
  const f = s.fort;
  const held = f?.oasite ?? 0;
  const c = trackCost(s, track);
  const price = (cost: number) => (held >= cost ? `◆ ${cost}` : `◆ ${held}/${cost}`);
  const state = (cost: number): CardState => (held >= cost ? 'ok' : 'short');
  switch (track) {
    case 'array': case 'bastion': {
      const n = f?.[track] ?? 0;
      const line = `+${pct(trackMult(track, n))}→${pct(trackMult(track, n + 1))}%`;
      const title = t(track === 'array' ? 'fort.array.line' : 'fort.bastion.line', { n: pct(trackMult(track, n + 1)) });
      if (!c.ok) {
        if (c.reason === 'disabled') return { state: 'off', tier: '—', line: '', price: '', title };
        // needs cannon level 3: show the cannon's level pips
        const lv = s.abilities.cannon.level;
        const pips = [1, 2, 3].map((i) => `<i class="${i <= lv ? 'on' : ''}"></i>`).join('');
        return { state: 'locked', tier: String(n), line: '', lineHtml: `<span class="req">${GLYPH.cannon}<span class="cp">${pips}</span></span>`, price: '', title };
      }
      return { state: state(c.cost), tier: String(n), line, price: price(c.cost), title };
    }
    case 'battery': {
      const n = f?.battery ?? 0;
      const G = FORT.battery.guns;
      const cost = (c as { cost: number }).cost;
      if (n < G) {
        const pips = Array.from({ length: G }, (_, i) => `<i class="${i < n ? 'on' : i === n ? 'nx' : ''}"></i>`).join('');
        return { state: state(cost), tier: String(n), line: '', lineHtml: `<span class="guns">${pips}</span>`, price: price(cost), title: t('fort.battery.guns', { n: n + 1 }) };
      }
      return { state: state(cost), tier: String(n), line: `+${pct(trackMult('battery', n))}→${pct(trackMult('battery', n + 1))}%`, price: price(cost), title: t('fort.battery.line', { n: pct(trackMult('battery', n + 1)) }) };
    }
    case 'plating': {
      const n = f?.plating ?? 0;
      const cap = platingCap(s);
      const title = t('fort.plating.line', { n, max: cap });
      if (!c.ok) return { state: 'full', tier: `${n}/${cap}`, line: t('fort.full'), price: '', title };
      return { state: state(c.cost), tier: `${n}/${cap}`, line: `+${FORT.plating.plates}`, price: price(c.cost), title };
    }
    case 'flash': {
      const title = t('fort.flash.line', { n: Math.round(FORT.flash.frac * 100) });
      const line = `−${Math.round(FORT.flash.frac * 100)}%`;
      if ((f?.charge ?? 0) > 0) {
        const cd = Math.max(f!.flashCd, f!.flashT >= 0 ? 0.01 : 0);
        return { state: cd > 0 ? 'full' : 'ready', tier: cd > 0 ? `${Math.ceil(f!.flashCd)}s` : '', line: t('fort.ready'), price: '', title };
      }
      if (!c.ok) return { state: 'locked', tier: '', line: t('fort.needRank', { n: FORT.flash.rank }), price: '', title };
      return { state: state(c.cost), tier: line, line: '', price: price(c.cost), title }; // numbers-forward: the −40 % is the headline
    }
  }
}

export class FortressPanel {
  readonly root: HTMLElement;
  readonly forgeBtn: HTMLButtonElement;
  private readonly cards = new Map<FortTrack, Card>();
  private readonly oasTxt: Text;
  private readonly rankTxt: Text;
  private readonly priceTxt: Text;
  private forgeKey = '';

  constructor(hooks: {
    /** `detail` of the click: 0 = keyboard / pad / assistive activation (pointer presses are handled on pointerdown). */
    forge(detail: number): void;
    card(track: FortTrack, state: CardState): void;
    close(): void;
  }) {
    this.root = el('div', {
      class: 'fpanel hidden', id: 'fort-panel', 'data-testid': 'fort-panel', 'data-focus-scope': 'fortress', role: 'dialog', 'aria-label': t('fort.title'),
    });
    const head = el('header', { class: 'fp-head' });
    head.append(elHtml('span', { class: 'fp-ico' }, FORT_GLYPH.fortress));
    const title = el('span', { class: 'fp-title' });
    title.append(el('b', {}, t('fort.title')));
    const rank = el('small', { class: 'fp-rank num', 'data-testid': 'fort-rank' });
    title.append(rank);
    this.rankTxt = new Text(rank);
    const oas = elHtml('span', { class: 'fp-oas num', 'data-testid': 'fort-oasite', title: t('fort.oasite') }, `<i>${FORT_GLYPH.oasite}</i>`);
    const oasN = el('b');
    oas.append(oasN);
    this.oasTxt = new Text(oasN);
    const close = el('button', { class: 'fp-x', 'data-act': 'close', 'data-testid': 'fort-close', 'aria-label': t('fort.close') }, '×');
    close.addEventListener('click', () => hooks.close());
    head.append(title, oas, close);

    this.forgeBtn = el('button', { class: 'fp-forge', 'data-testid': 'fort-forge' });
    this.forgeBtn.innerHTML = `<span class="fk"><i>${FORT_GLYPH.oasite}</i>${t('fort.forge')}</span><span class="fp-price"><i>${GLYPH.solite}</i><b class="num"></b></span>`;
    this.priceTxt = new Text(this.forgeBtn.querySelector<HTMLElement>('.fp-price b')!);
    // hold-to-repeat is driven by the feature (pointer / pad); plain clicks (keyboard, pad A, assistive tech) forge once
    this.forgeBtn.addEventListener('click', (e) => hooks.forge(e.detail));

    const grid = el('div', { class: 'fp-cards' });
    for (const track of FORT_TRACKS) {
      const btn = el('button', { class: `fc fc-${track}`, 'data-card': track, 'data-testid': `fort-card-${track}` });
      btn.innerHTML = `<span class="fc-ico">${FORT_ICON[track]}</span><span class="fc-nm">${t(`fort.${track}`)}</span><span class="fc-tier num"></span><span class="fc-ln num"></span><span class="fc-pr num"></span>`;
      const card: Card = {
        btn, key: '',
        tier: new Text(btn.querySelector<HTMLElement>('.fc-tier')!),
        line: btn.querySelector<HTMLElement>('.fc-ln')!,
        price: new Text(btn.querySelector<HTMLElement>('.fc-pr')!),
      };
      btn.addEventListener('click', () => hooks.card(track, (btn.dataset.state ?? 'ok') as CardState));
      this.cards.set(track, card);
      grid.append(btn);
    }
    this.root.append(head, this.forgeBtn, grid);
  }

  get open(): boolean { return !this.root.classList.contains('hidden'); }

  show(on: boolean): void {
    if (on === this.open) return;
    this.root.classList.toggle('hidden', !on);
    if (on) retrigger(this.root, 'pop');
  }

  update(s: GameState): void {
    const f = s.fort;
    this.oasTxt.set(String(f?.oasite ?? 0));
    this.rankTxt.set(t('fort.rank', { n: fortRank(s) }));
    const price = forgePrice(s);
    this.priceTxt.set(String(price));
    const fk = `${price <= s.money}`;
    if (fk !== this.forgeKey) { this.forgeKey = fk; this.forgeBtn.classList.toggle('poor', price > s.money); }
    for (const [track, c] of this.cards) {
      const v = cardView(s, track);
      const key = `${v.state}|${v.tier}|${v.line}|${v.lineHtml ?? ''}|${v.price}`;
      if (key === c.key) continue;
      c.key = key;
      c.btn.dataset.state = v.state;
      c.btn.className = `fc fc-${track} ${v.state}`;
      c.btn.disabled = v.state === 'locked' || v.state === 'off' || (v.state === 'full' && track !== 'flash');
      c.btn.title = `${t(`fort.${track}`)} — ${v.title}`;
      c.btn.setAttribute('aria-label', `${t(`fort.${track}`)} ${v.tier} ${v.title} ${v.price}`);
      c.tier.set(v.tier);
      if (v.lineHtml) c.line.innerHTML = v.lineHtml; else c.line.textContent = v.line;
      c.price.set(v.price);
    }
  }

  /** Deny feedback on a card (short on Oasite): shake red, FORGE pulses. */
  deny(track: FortTrack | null): void {
    if (track) { const c = this.cards.get(track); if (c) retrigger(c.btn, 'deny'); }
    retrigger(this.forgeBtn, track ? 'nudge' : 'deny'); // not 'hint': that is the HUD hint pill's class (absolute, centred)
  }

  /** Purchase feedback on a card. */
  bought(track: FortTrack): void {
    const c = this.cards.get(track);
    if (c) retrigger(c.btn, 'bought');
  }

  forged(): void { retrigger(this.forgeBtn, 'bought'); }

  cardEl(track: FortTrack): HTMLButtonElement | undefined { return this.cards.get(track)?.btn; }
}

