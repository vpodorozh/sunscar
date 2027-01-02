// Campaign screen (mission select, docs/tech/CAMPAIGN.md §2.2). OWNER: package B. Loaded as a lazy chunk (dynamic
// import from features/campaign.ts). FROZEN in P0: the options, MissionView / MapTeaser and every data-testid
// (campaign-layer, mission-node-<id>, mission-start, campaign-back, map-card-<id>). Icons and numbers only.
//
// Controls: nodes, START, BACK (and the map cards once unlocked). Focusing a node selects it; a pointer click only
// selects, an activation by key or pad (click without a pointer, detail 0) on the chosen node starts it.
//
// CHUNK RULE (Vite 8 / Rolldown): NO value imports from the entry's module graph here (type imports only). A lazy
// chunk may not import from the entry chunk, so shared value modules (even ui/dom + ui/i18n) get split out of the
// entry into an extra boot-time common chunk (measured in P0: +10 KB gzip initial). `t` arrives via the options.
// Goal icons come from the sprite ui/icons/goals.ts installs; turret icons are copied from the build bar.
import type { CampaignData } from '../app/slices/campaign';
import type { GoalDef } from '../sim/data/missions';
import type { MechanicDef, MapId, MissionId, MutatorId, TurretType } from '../sim/types';
import type { t as translate } from './i18n';
import './css/campaignLayer.css';

/** Static facts of one mission for the path and the mission card (built from MissionDef by the feature). */
export interface MissionView {
  id: MissionId;
  /** Node label: '1'…'9', 'S' for the side mission. */
  label: string;
  name: string;
  map: MapId; mapName: string;
  waves: number;
  /** null = every available turret; [] = fortress only. */
  allow: readonly TurretType[] | null;
  fort: boolean;
  mutators: readonly MutatorId[];
  /** RunMods.padLimit after the mission's ops (null = none). */
  padLimit: number | null;
  /** The final wave is a boss wave. */
  boss: boolean;
  /** The map's mechanic (flood / grove / gate icon), null for none. */
  mech: MechanicDef['kind'] | null;
  goals: readonly [GoalDef, GoalDef];
  side: boolean;
  after: MissionId | null;
}

/** One of the three reward-map cards at the end of the path. */
export interface MapTeaser { id: MapId; name: string }

export interface CampaignScreenOptions {
  missions: MissionView[];
  maps: MapTeaser[];
  /** ui/i18n `t`, injected (chunk rule above). */
  t: typeof translate;
  onStart(id: MissionId): void;
  onClose(): void;
  onPickMap(id: MapId): void;
}

/** Kept local (no value import from app/campaign.ts) so this lazy chunk shares nothing heavy with the entry. */
const starsOf = (d: Readonly<CampaignData>, id: MissionId): number => d.best[id]?.stars ?? 0;

/** Copy of sim/data/mutators glyphs (chunk rule). */
const GLYPHS: Record<MutatorId, string> = {
  swarm: '⁂', glass: '◇', blackout: '◐', ironclad: '▣', nobastion: '⊘', richveins: '◆', fastforward: '»', airraid: '⋀', twinworms: '∞', budget: '▥', overclock: 'ϟ',
};

/** Local copy of ui/dom `el` (chunk rule). */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Local copy of ui/icons/goals `icon` (chunk rule). */
function icon(k: string): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', `gi gi-${k}`);
  svg.setAttribute('viewBox', '0 0 32 32');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `#gi-${k}`);
  svg.append(use);
  return svg;
}

const clockText = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const goalNumber = (g: GoalDef): string => (g.k === 'combo' || g.k === 'core' ? `≥ ${g.min}` : g.k === 'boss' || g.k === 'time' ? `≤ ${clockText(g.max)}` : `≤ ${g.max}`);
const goalText = (t: typeof translate, g: GoalDef): string => (g.k === 'combo' || g.k === 'core' ? t(`goal.${g.k}`, { n: g.min })
  : g.k === 'boss' || g.k === 'time' ? t(`goal.${g.k}`, { t: clockText(g.max) }) : t(`goal.${g.k}`, { n: g.max }));

export class CampaignScreen {
  readonly root: HTMLElement;
  private readonly stars: HTMLElement;
  private readonly card: HTMLElement;
  private readonly info: HTMLElement;
  private readonly startBtn: HTMLButtonElement;
  private readonly nodes = new Map<MissionId, HTMLButtonElement>();
  private readonly mapCards = new Map<MapId, HTMLButtonElement>();
  private data: Readonly<CampaignData> | null = null;
  private readonly byId: Map<MissionId, MissionView>;
  private selected: MissionId | null = null;

  private readonly t: typeof translate;

  constructor(private readonly opts: CampaignScreenOptions) {
    this.t = opts.t;
    const t = opts.t;
    this.byId = new Map(opts.missions.map((m) => [m.id, m]));
    this.root = el('div', { class: 'screen campaign-layer hidden', 'data-testid': 'campaign-layer', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('camp.title') });
    // Enter / Space belong to the focused control here, never to the start screen behind (global run shortcut)
    this.root.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') e.stopPropagation(); });

    const head = el('div', { class: 'camp-head' });
    this.stars = el('div', { class: 'camp-stars num' });
    const back = el('button', { class: 'ghost camp-back', 'data-testid': 'campaign-back' }, t('settings.back'));
    back.addEventListener('click', () => opts.onClose());
    head.append(el('h2', {}, t('camp.title')), this.stars, back);

    const path = el('div', { class: 'camp-path' });
    let main = 0;
    let mainOfSide = 1;
    for (const m of opts.missions) {
      if (!m.side) main++;
      else mainOfSide = opts.missions.filter((x) => !x.side).findIndex((x) => x.id === m.after) + 1;
      const pos = m.side ? mainOfSide : main;
      const b = el('button', { class: `camp-node${m.side ? ' side' : ''}${pos % 2 ? ' odd' : ''}`, style: `--pos:${pos}`, 'data-testid': `mission-node-${m.id}`, 'data-mission': m.id });
      const lock = el('span', { class: 'camp-lock' });
      lock.append(icon('lock'));
      const pips = el('span', { class: 'camp-pips', 'aria-hidden': 'true' });
      for (let i = 0; i < 3; i++) pips.append(icon('star'));
      b.append(el('b', {}, m.label), lock, pips);
      b.addEventListener('focus', () => this.select(m.id));
      b.addEventListener('click', (e) => {
        if (e.detail === 0 && this.selected === m.id) this.start();
        else this.select(m.id);
      });
      this.nodes.set(m.id, b);
      path.append(b);
    }

    const maps = el('div', { class: 'camp-maps' });
    const gate = el('span', { class: 'camp-gate', 'aria-hidden': 'true' });
    gate.append(icon('gates'));
    maps.append(gate);
    for (const mp of opts.maps) {
      const b = el('button', { class: `camp-map map-${mp.id}`, 'data-testid': `map-card-${mp.id}` });
      const lock = el('span', { class: 'camp-lock' });
      lock.append(icon('lock'));
      b.append(el('span', { class: 'camp-swatch' }), el('span', { class: 'camp-mapname' }, mp.name), lock);
      b.addEventListener('click', () => this.pickMap(mp.id));
      this.mapCards.set(mp.id, b);
      maps.append(b);
    }

    this.card = el('div', { class: 'camp-card' });
    this.info = el('div', { class: 'camp-info' });
    this.startBtn = el('button', { class: 'big camp-start', 'data-testid': 'mission-start' }, t('camp.start'));
    this.startBtn.addEventListener('click', () => this.start());
    this.card.append(this.info, this.startBtn);

    const scroll = el('div', { class: 'camp-scroll' });
    scroll.append(path, maps);
    const body = el('div', { class: 'camp-body' });
    body.append(scroll, this.card);
    this.root.append(head, body);
  }

  /** Show the layer with `selected` chosen (null: the next open mission). */
  open(selected: MissionId | null): void {
    this.root.classList.remove('hidden');
    const d = this.data;
    const first = d && this.opts.missions.find((m) => !m.side && this.unlocked(d, m.id) && !d.best[m.id]);
    const id = (selected && d && this.unlocked(d, selected) ? selected : first?.id) ?? this.opts.missions[0]?.id ?? null;
    this.select(id);
    this.startBtn.focus({ preventScroll: true });
    if (id) this.nodes.get(id)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  close(): void { this.root.classList.add('hidden'); }

  get isOpen(): boolean { return !this.root.classList.contains('hidden'); }

  /** New slice data: stars, locks, map cards. */
  refresh(data: Readonly<CampaignData>): void {
    this.data = data;
    const total = this.opts.missions.reduce((n, m) => n + starsOf(data, m.id), 0);
    this.stars.textContent = this.t('camp.stars', { n: total, m: this.opts.missions.length * 3 });
    for (const [id, b] of this.nodes) {
      const open = this.unlocked(data, id);
      const n = starsOf(data, id);
      b.disabled = !open;
      b.classList.toggle('locked', !open);
      b.classList.toggle('won', n > 0);
      b.dataset.stars = String(n);
      b.querySelectorAll('.camp-pips svg').forEach((s, i) => s.classList.toggle('on', i < n));
      const m = this.byId.get(id)!;
      b.setAttribute('aria-label', `${m.label} ${this.t(`mission.${id}`)}, ${open ? this.t('camp.stars', { n, m: 3 }) : this.t('camp.locked')}`);
    }
    for (const [id, b] of this.mapCards) {
      b.disabled = !data.done;
      b.classList.toggle('locked', !data.done);
      b.setAttribute('aria-label', `${this.t(`map.${id}`)}, ${this.t(data.done ? 'camp.unlocked' : 'camp.locked')}`);
    }
    this.render();
  }

  /** CAMPAIGN §1.1 (same rule as app/campaign.ts missionOpen): open when the mission before it has a star. */
  private unlocked(d: Readonly<CampaignData>, id: MissionId): boolean {
    const after = this.byId.get(id)?.after;
    return after === null || (after !== undefined && starsOf(d, after) > 0);
  }

  private start(): void {
    if (this.selected && this.data && this.unlocked(this.data, this.selected)) this.opts.onStart(this.selected);
  }

  /** An unlocked reward map: choose it in the start screen's MAP row. */
  private pickMap(id: MapId): void {
    if (!this.data?.done) return;
    this.opts.onPickMap(id);
    document.querySelector<HTMLButtonElement>(`[data-testid="select-map-${id}"]`)?.click();
  }

  private select(id: MissionId | null): void {
    if (id === this.selected && this.info.childElementCount) return;
    this.selected = id;
    this.render();
  }

  private chip(cls: string, label: string, ...content: (Node | string)[]): HTMLElement {
    const c = el('span', { class: `camp-chip ${cls}`, role: 'img', 'aria-label': label, title: label });
    c.append(...content);
    return c;
  }

  private render(): void {
    const t = this.t;
    const m = this.selected ? this.byId.get(this.selected) : undefined;
    for (const [k, b] of this.nodes) b.classList.toggle('on', k === m?.id);
    const open = !!m && !!this.data && this.unlocked(this.data, m.id);
    this.startBtn.disabled = !open;
    this.startBtn.toggleAttribute('data-focus-initial', open);
    this.info.replaceChildren();
    if (!m) return;
    const best = this.data?.best[m.id];

    const title = el('div', { class: 'camp-title' });
    title.append(el('i', { class: 'num' }, m.label), el('b', {}, t(`mission.${m.id}`)));
    if (m.side) title.append(el('em', {}, t('camp.side')));
    const meta = el('div', { class: 'camp-meta' });
    meta.append(el('span', {}, t(`map.${m.map}`)), el('span', { class: 'num' }, t('camp.waves', { n: m.waves })));

    // allowed turrets as the build-bar icons; a fortress icon alone for the fortress-only mission
    const turrets = el('div', { class: 'camp-turrets' });
    const fortOnly = m.allow?.length === 0;
    if (fortOnly) turrets.append(this.chip('fort', t('camp.rule.fort'), icon('fort')));
    else {
      const bar = [...document.querySelectorAll<HTMLElement>('[data-testid="build-bar"] button[data-testid^="build-"]')];
      for (const card of bar) {
        const type = card.dataset.testid!.slice(6) as TurretType;
        const svg = card.querySelector('.ico svg');
        if (svg && (!m.allow || m.allow.includes(type))) turrets.append(this.chip(`tur t-${type}`, card.title, svg.cloneNode(true)));
      }
    }

    const rules = el('div', { class: 'camp-rules' });
    for (const id of m.mutators) rules.append(this.chip('mut', t(`mutator.${id}`), el('b', {}, GLYPHS[id]), el('small', {}, t(`mutator.${id}`))));
    if (m.padLimit !== null && !fortOnly) rules.append(this.chip('pads', t('camp.rule.pads', { n: m.padLimit }), icon('turrets'), el('b', { class: 'num' }, String(m.padLimit))));
    if (m.fort && !fortOnly) rules.append(this.chip('fort', t('fort.title'), icon('fort')));
    if (m.boss) rules.append(this.chip('boss', t('camp.boss'), icon('boss')));
    if (m.mech) rules.append(this.chip('mech', t(`map.${m.map}`), icon(m.mech)));

    const goals = el('div', { class: 'camp-goals' });
    m.goals.forEach((g, i) => {
      const met = !!best && !!(best.mask & (1 << i));
      const row = el('div', { class: `camp-goal${met ? ' met' : ''}`, role: 'img', 'aria-label': goalText(t, g) });
      row.append(icon(g.k), el('b', { class: 'num' }, goalNumber(g)), icon('star'));
      goals.append(row);
    });
    this.info.append(title, meta, turrets, rules, goals);
  }
}
