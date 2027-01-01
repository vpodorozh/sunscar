// Arsenal overlay (roadmap 2.3 / 2.4, PHASE2 §C.3): tabs PERKS · FEATS · MEDALS · STYLE over the start screen.
// Plain DOM, rebuilt per change (a few dozen nodes). Every control is a native button: touch, mouse and keyboard work
// without extra code; ←/→ move between tabs, Esc closes (the feature owns key capture and focus return).
import { FEAT_GROUPS, FEATS, type FeatDef } from '../sim/data/feats';
import { PERKS } from '../sim/data/perks';
import { DIFFICULTY_IDS, LENGTH_IDS } from '../sim/ids';
import type { MapId, MutatorId, PerkId } from '../sim/types';
import { cssHex, FX_PALETTES, PALETTE_IDS, type PaletteId } from '../render/palette';
import type { ArsenalResult } from '../app/arsenal';
import type { Medal } from '../app/bus';
import type { ArsenalData } from '../app/slices/arsenal';
import { el, elHtml, esc } from './dom';
import './css/arsenal.css';

const S = {
  title: 'ARSENAL',
  cores: 'CORES',
  done: 'DONE',
  tabs: { perks: 'PERKS', feats: 'FEATS', medals: 'MEDALS', style: 'STYLE' },
  slots: 'LOADOUT',
  slot: 'SLOT',
  empty: 'EMPTY',
  equipped: 'EQUIPPED',
  equip: 'EQUIP',
  active: 'ACTIVE',
  select: 'SELECT',
  unlocked: 'UNLOCKED',
  free: 'FREE',
  perksNote: 'Perks are off on Scorched and in the Daily Strike',
  mutators: 'MUTATORS',
  content: 'CONTENT',
  featsDone: 'UNLOCKED',
  medalsNote: 'First win +15 · flawless +15 more',
  groups: { skill: 'SKILL', style: 'STYLE', volume: 'VOLUME', discovery: 'DISCOVERY' },
  lengths: { skirmish: 'SKIRMISH', siege: 'SIEGE' },
  diffs: { recruit: 'RECRUIT', veteran: 'VETERAN', scorched: 'SCORCHED' },
  medal: { win: 'WIN', flawless: 'FLAWLESS', none: '—' },
  maps: { scar: 'THE SCAR', glasspan: 'GLASSPAN', twinmaw: 'TWIN MAW' } as Record<string, string>,
} as const;

const MUTATOR_NAMES: Record<MutatorId, string> = {
  swarm: 'SWARM', glass: 'GLASS', blackout: 'BLACKOUT', ironclad: 'IRONCLAD', nobastion: 'NO BASTION', richveins: 'RICH VEINS',
  fastforward: 'FAST FORWARD', airraid: 'AIR RAID', twinworms: 'TWIN WORMS', budget: 'BUDGET', overclock: 'OVERCLOCK',
};

export type ArsenalTab = 'perks' | 'feats' | 'medals' | 'style';
export const ARSENAL_TABS: readonly ArsenalTab[] = ['perks', 'feats', 'medals', 'style'];

export interface ArsenalDeps {
  ledger(): Readonly<ArsenalData>;
  perkOrder: readonly PerkId[];
  mutators: readonly MutatorId[];
  slotPrices: readonly number[];
  unlockPrice(id: string): number;
  isUnlocked(id: string): boolean;
  featUnlocked(id: string): boolean;
  featProgress(f: FeatDef): [number, number] | null;
  featCores(id: string): number;
  maps(): readonly MapId[];
  /** Phase-3 turrets / maps on sale (available content only; empty hides the section). */
  content(): readonly { id: string; kind: 'turret' | 'map'; name: string; price: number }[];
  medal(map: MapId, length: string, difficulty: string): Medal | null;
  buyPerk(id: PerkId): ArsenalResult;
  toggleEquip(id: PerkId): ArsenalResult;
  buySlot(): ArsenalResult;
  buyUnlock(id: string): ArsenalResult;
  setPalette(id: PaletteId): ArsenalResult;
  /** UI sound: success / refusal / neutral click. */
  sound(kind: 'buy' | 'deny' | 'click'): void;
  onClose(): void;
}

const CORE = '<i class="ars-core" aria-hidden="true"></i>';
const price = (n: number) => `${CORE}<b class="num">${n}</b>`;

export class ArsenalView {
  readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly coresN: HTMLElement;
  private readonly body: HTMLElement;
  private readonly tabBtns = new Map<ArsenalTab, HTMLButtonElement>();
  private tab: ArsenalTab = 'perks';
  private lastCores = -1;
  /** testid to pop after the next render (purchase feedback) / to shake (refusal). */
  private pulse: { id: string; cls: 'bought' | 'denied' } | null = null;

  constructor(private readonly d: ArsenalDeps) {
    this.root = el('div', { class: 'screen arsenal-layer hidden' });
    this.panel = el('div', { class: 'ars-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ars-title', 'data-testid': 'arsenal-panel' });
    const head = el('header', { class: 'ars-head' });
    this.coresN = el('b', { class: 'num', 'data-testid': 'arsenal-cores' });
    const cores = el('div', { class: 'ars-cores' });
    cores.append(el('i', { class: 'ars-core lg', 'aria-hidden': 'true' }), this.coresN, el('span', { class: 'micro' }, S.cores));
    head.append(el('h2', { id: 'ars-title' }, S.title), cores);

    const nav = el('div', { class: 'ars-tabs', role: 'tablist', 'aria-label': S.title });
    for (const t of ARSENAL_TABS) {
      const b = el('button', { class: 'ars-tab', role: 'tab', 'data-testid': `arsenal-tab-${t}`, 'aria-controls': 'ars-body' }, S.tabs[t]);
      b.addEventListener('click', () => this.show(t, true));
      b.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const i = ARSENAL_TABS.indexOf(this.tab) + (e.key === 'ArrowRight' ? 1 : -1);
        this.show(ARSENAL_TABS[(i + ARSENAL_TABS.length) % ARSENAL_TABS.length]!, true);
        this.tabBtns.get(this.tab)!.focus();
      });
      this.tabBtns.set(t, b);
      nav.append(b);
    }
    this.body = el('div', { class: 'ars-body', id: 'ars-body', role: 'tabpanel' });
    const done = el('button', { class: 'big', 'data-testid': 'arsenal-close' }, S.done);
    done.addEventListener('click', () => d.onClose());
    this.panel.append(head, nav, this.body, done);
    this.root.append(this.panel);
    // a tap on the dimmed backdrop (outside the panel) closes too
    this.root.addEventListener('click', (e) => { if (e.target === this.root) d.onClose(); });
  }

  /** Focus the active tab (on open). */
  focus(): void { this.tabBtns.get(this.tab)?.focus(); }

  show(t: ArsenalTab, click = false): void {
    if (click && t !== this.tab) this.d.sound('click');
    this.tab = t;
    this.body.scrollTop = 0;
    this.render();
  }

  /** Re-render the active tab (ledger / feats / medals changed). Keeps focus on the same control. */
  render(): void {
    const focusId = (document.activeElement as HTMLElement | null)?.closest?.('.ars-body [data-testid]')?.getAttribute('data-testid') ?? null;
    const l = this.d.ledger();
    this.coresN.textContent = String(l.cores);
    if (this.lastCores >= 0 && l.cores !== this.lastCores) {
      const c = this.coresN.parentElement!;
      c.classList.remove('up', 'down');
      void c.offsetWidth;
      c.classList.add(l.cores > this.lastCores ? 'up' : 'down');
    }
    this.lastCores = l.cores;
    for (const [t, b] of this.tabBtns) {
      b.setAttribute('aria-selected', String(t === this.tab));
      b.tabIndex = t === this.tab ? 0 : -1;
    }
    this.body.replaceChildren(...this.build(l));
    if (focusId) this.body.querySelector<HTMLElement>(`[data-testid="${focusId}"]`)?.focus();
    if (this.pulse) {
      const n = this.body.querySelector<HTMLElement>(`[data-testid="${this.pulse.id}"]`);
      if (n) { n.classList.remove('bought', 'denied'); void n.offsetWidth; n.classList.add(this.pulse.cls); }
      this.pulse = null;
    }
  }

  private build(l: Readonly<ArsenalData>): HTMLElement[] {
    switch (this.tab) {
      case 'perks': return this.perks(l);
      case 'feats': return this.feats();
      case 'medals': return this.medals();
      case 'style': return this.style(l);
    }
  }

  /** Run an action; pop the control on success, shake it on refusal. */
  private act(testId: string, r: () => ArsenalResult, neutral = false): void {
    const res = r();
    this.pulse = { id: testId, cls: res.ok ? 'bought' : 'denied' };
    this.d.sound(res.ok ? (neutral ? 'click' : 'buy') : 'deny');
    this.render();
  }

  private card(testId: string, cls: string, html: string, onClick: () => void, label: string): HTMLButtonElement {
    const b = elHtml('button', { class: `ars-card ${cls}`, 'data-testid': testId, 'aria-label': label }, html); // static catalogue + numbers
    b.addEventListener('click', onClick);
    return b;
  }

  private section(title: string, note?: string): HTMLElement {
    const h = el('div', { class: 'ars-sec' });
    h.append(el('span', { class: 'micro' }, title));
    if (note) h.append(el('span', { class: 'ars-note' }, note));
    return h;
  }

  // ---- PERKS ----
  private perks(l: Readonly<ArsenalData>): HTMLElement[] {
    const slots = el('div', { class: 'ars-slots', 'data-testid': 'arsenal-slots' });
    for (let i = 0; i < this.d.slotPrices.length; i++) {
      const owned = i < l.slots;
      const perk = l.equipped[i];
      if (owned && perk) {
        slots.append(this.card(`slot-${i + 1}`, 'ars-slot filled', `<span class="micro">${S.slot} ${i + 1}</span><b>${PERKS[perk].name}</b><span class="ars-eff">${PERKS[perk].effect}</span>`,
          () => this.act(`perk-${perk}`, () => this.d.toggleEquip(perk), true), `${PERKS[perk].name} equipped, tap to remove`));
      } else if (owned) {
        const s = elHtml('div', { class: 'ars-card ars-slot empty', 'data-testid': `slot-${i + 1}` }, `<span class="micro">${S.slot} ${i + 1}</span><b>${S.empty}</b>`);
        slots.append(s);
      } else if (i === l.slots) {
        const p = this.d.slotPrices[i]!;
        slots.append(this.card('arsenal-slot-buy', `ars-slot buy ${l.cores >= p ? 'afford' : 'locked'}`, `<span class="micro">${S.slot} ${i + 1}</span><span class="ars-price">${price(p)}</span>`,
          () => this.act('arsenal-slot-buy', () => this.d.buySlot()), `Buy slot ${i + 1} for ${p} Cores`));
      } else {
        slots.append(elHtml('div', { class: 'ars-card ars-slot locked far' }, `<span class="micro">${S.slot} ${i + 1}</span><span class="ars-price">${price(this.d.slotPrices[i]!)}</span>`));
      }
    }
    const grid = el('div', { class: 'ars-grid' });
    for (const id of this.d.perkOrder) {
      const p = PERKS[id];
      const owned = l.perks.includes(id);
      const on = l.equipped.includes(id);
      const state = on ? 'on' : owned ? 'owned' : l.cores >= p.price ? 'afford' : 'locked';
      const foot = on ? `<span class="ars-state">${S.equipped}</span>` : owned ? `<span class="ars-state">${S.equip}</span>` : `<span class="ars-price">${price(p.price)}</span>`;
      grid.append(this.card(`perk-${id}`, `perk ${state}`, `<b>${p.name}</b><span class="ars-eff">${p.effect}</span>${foot}`,
        () => this.act(`perk-${id}`, () => (owned ? this.d.toggleEquip(id) : this.d.buyPerk(id)), owned),
        `${p.name}: ${p.effect}. ${on ? S.equipped : owned ? S.equip : `${p.price} ${S.cores}`}`));
    }
    const muts = el('div', { class: 'ars-grid small' });
    for (const id of this.d.mutators) {
      const have = this.d.isUnlocked(id);
      const pr = this.d.unlockPrice(id);
      const state = have ? 'owned' : l.cores >= pr ? 'afford' : 'locked';
      const foot = have ? `<span class="ars-state">${S.unlocked}</span>` : `<span class="ars-price">${price(pr)}</span>`;
      muts.append(this.card(`unlock-${id}`, `mut ${state}`, `<b>${MUTATOR_NAMES[id]}</b>${foot}`,
        () => (have ? undefined : this.act(`unlock-${id}`, () => this.d.buyUnlock(id))), `${MUTATOR_NAMES[id]} mutator. ${have ? S.unlocked : `${pr} ${S.cores}`}`));
    }
    const out = [this.section(S.slots, S.perksNote), slots, grid, this.section(S.mutators), muts];
    const items = this.d.content();
    if (items.length) {
      const content = el('div', { class: 'ars-grid small' });
      for (const c of items) {
        const have = this.d.isUnlocked(c.id);
        const state = have ? 'owned' : l.cores >= c.price ? 'afford' : 'locked';
        const foot = have ? `<span class="ars-state">${S.unlocked}</span>` : `<span class="ars-price">${price(c.price)}</span>`;
        const name = c.name.toUpperCase();
        content.append(this.card(`unlock-${c.id}`, `mut ${state}`, `<b>${name}</b>${foot}`,
          () => (have ? undefined : this.act(`unlock-${c.id}`, () => this.d.buyUnlock(c.id))), `${name} ${c.kind}. ${have ? S.unlocked : `${c.price} ${S.cores}`}`));
      }
      out.push(this.section(S.content), content);
    }
    return out;
  }

  // ---- FEATS ----
  private feats(): HTMLElement[] {
    const done = FEATS.filter((f) => this.d.featUnlocked(f.id)).length;
    const out: HTMLElement[] = [];
    const head = el('div', { class: 'ars-sec' });
    head.append(el('span', { class: 'micro' }, S.featsDone), el('b', { class: 'num ars-count', 'data-testid': 'feats-count' }, `${done} / ${FEATS.length}`));
    out.push(head);
    for (const g of FEAT_GROUPS) {
      out.push(this.section(S.groups[g]));
      const grid = el('div', { class: 'ars-grid feats' });
      for (const f of FEATS.filter((x) => x.group === g)) {
        const got = this.d.featUnlocked(f.id);
        const prog = got ? null : this.d.featProgress(f);
        const pips = [1, 2, 3].map((i) => `<i class="${i <= f.tier ? 'on' : ''}"></i>`).join('');
        const bar = prog ? `<span class="ars-bar" style="--p:${Math.round((prog[0] / prog[1]) * 100)}%"><span class="num">${esc(prog[0])} / ${esc(prog[1])}</span></span>` : '';
        const cell = elHtml('div', { class: `ars-card feat ${got ? 'got' : ''}`, 'data-testid': `feat-${f.id}`, role: 'group', 'aria-label': `${f.name}: ${f.desc}${got ? ', unlocked' : ''}` },
          `<span class="ars-pips" aria-hidden="true">${pips}</span><b>${f.name}</b><span class="ars-eff">${f.desc}</span>${bar}<span class="ars-reward">+${this.d.featCores(f.id)}${CORE}</span>`);
        grid.append(cell);
      }
      out.push(grid);
    }
    return out;
  }

  // ---- MEDALS ----
  private medals(): HTMLElement[] {
    const out: HTMLElement[] = [this.section(S.tabs.medals, S.medalsNote)];
    for (const map of this.d.maps()) {
      const table = el('div', { class: 'ars-medals', role: 'table', 'aria-label': S.maps[map] ?? map.toUpperCase() });
      table.append(el('div', { class: 'ars-mhead micro', role: 'columnheader' }, S.maps[map] ?? map.toUpperCase()));
      for (const dif of DIFFICULTY_IDS) table.append(el('div', { class: 'ars-mhead micro', role: 'columnheader' }, S.diffs[dif]));
      for (const len of LENGTH_IDS) {
        table.append(el('div', { class: 'ars-mrow micro', role: 'rowheader' }, S.lengths[len]));
        for (const dif of DIFFICULTY_IDS) {
          const m = this.d.medal(map, len, dif);
          table.append(elHtml('div', { class: `ars-medal ${m ?? 'none'}`, role: 'cell', 'data-testid': `arsenal-medal-${map}-${len}-${dif}` },
            m ? `<i aria-hidden="true"></i>${esc(S.medal[m] ?? '')}` : S.medal.none));
        }
      }
      out.push(table);
    }
    return out;
  }

  // ---- STYLE ----
  private style(l: Readonly<ArsenalData>): HTMLElement[] {
    const grid = el('div', { class: 'ars-grid style' });
    for (const id of PALETTE_IDS) {
      const p = FX_PALETTES[id];
      const have = this.d.isUnlocked(id);
      const on = l.palette === id;
      const state = on ? 'on' : have ? 'owned' : l.cores >= p.price ? 'afford' : 'locked';
      const sw = `linear-gradient(90deg, ${cssHex(p.fire[1])} 0%, ${cssHex(p.fireball[1])} 30%, ${cssHex(p.spark[0])} 55%, ${cssHex(p.ring)} 75%, ${cssHex(p.trail[1])} 100%)`;
      const foot = on ? `<span class="ars-state">${S.active}</span>` : have ? `<span class="ars-state">${S.select}</span>` : `<span class="ars-price">${price(p.price)}</span>`;
      const b = this.card(`palette-${id}`, `pal ${state}`, `<span class="ars-swatch" style="background:${sw}"></span><b>${p.name}</b>${foot}`,
        () => this.act(`palette-${id}`, () => (have ? this.d.setPalette(id) : this.d.buyUnlock(id)), have),
        `${p.name} palette. ${on ? S.active : have ? S.select : `${p.price} ${S.cores}`}`);
      grid.append(b);
    }
    return [this.section(S.tabs.style), grid];
  }

  setVisible(on: boolean): void {
    this.root.classList.toggle('hidden', !on);
    if (on) { this.lastCores = -1; this.render(); }
  }
}
