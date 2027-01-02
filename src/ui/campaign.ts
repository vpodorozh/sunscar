// Campaign screen (mission select, docs/tech/CAMPAIGN.md §2.2). OWNER: package B. Loaded as a lazy chunk (dynamic
// import from features/campaign.ts). FROZEN in P0: the options, MissionView / MapTeaser and every data-testid
// (campaign-layer, mission-node-<id>, mission-start, campaign-back, map-card-<id>). P0 body: plain buttons.
//
// CHUNK RULE (Vite 8 / Rolldown): NO value imports from the entry's module graph here (type imports only). A lazy
// chunk may not import from the entry chunk, so shared value modules (even ui/dom + ui/i18n) get split out of the
// entry into an extra boot-time common chunk (measured in P0: +10 KB gzip initial). `t` arrives via the options.
import type { CampaignData } from '../app/slices/campaign';
import type { GoalDef } from '../sim/data/missions';
import type { MechanicDef, MapId, MissionId, MutatorId, TurretType } from '../sim/types';
import type { t as translate } from './i18n';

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

/** Local copy of ui/dom `el` (chunk rule). */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

const goalText = (t: typeof translate, g: GoalDef): string => (g.k === 'combo' || g.k === 'core' ? t(`goal.${g.k}`, { n: g.min }) : g.k === 'boss' || g.k === 'time' ? t(`goal.${g.k}`, { t: g.max }) : t(`goal.${g.k}`, { n: g.max }));

export class CampaignScreen {
  readonly root: HTMLElement;
  private readonly stars: HTMLElement;
  private readonly path: HTMLElement;
  private readonly card: HTMLElement;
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
    this.root = el('div', { class: 'screen campaign-layer hidden', 'data-testid': 'campaign-layer', role: 'dialog', 'aria-modal': 'true' });
    const head = el('div', { class: 'camp-head' });
    this.stars = el('div', { class: 'camp-stars num' });
    const back = el('button', { class: 'ghost', 'data-testid': 'campaign-back' }, t('settings.back'));
    back.addEventListener('click', () => opts.onClose());
    head.append(el('h2', {}, t('camp.title')), this.stars, back);
    this.path = el('div', { class: 'camp-path' });
    for (const m of opts.missions) {
      const b = el('button', { class: 'camp-node', 'data-testid': `mission-node-${m.id}`, 'data-mission': m.id }, m.label);
      b.addEventListener('click', () => this.select(m.id));
      this.nodes.set(m.id, b);
      this.path.append(b);
    }
    const maps = el('div', { class: 'camp-maps' });
    for (const mp of opts.maps) {
      const b = el('button', { class: 'camp-map', 'data-testid': `map-card-${mp.id}` }, mp.name);
      b.addEventListener('click', () => { if (this.data?.done) opts.onPickMap(mp.id); });
      this.mapCards.set(mp.id, b);
      maps.append(b);
    }
    this.card = el('div', { class: 'camp-card' });
    this.startBtn = el('button', { class: 'big', 'data-testid': 'mission-start' }, t('camp.start'));
    this.startBtn.addEventListener('click', () => { if (this.selected && this.data && this.unlocked(this.data, this.selected)) opts.onStart(this.selected); });
    this.root.append(head, this.path, maps, this.card, this.startBtn);
  }

  /** Show the layer with `selected` chosen (null: the next open mission). */
  open(selected: MissionId | null): void {
    this.root.classList.remove('hidden');
    const first = this.opts.missions.find((m) => this.data && this.unlocked(this.data, m.id) && !this.data.best[m.id]) ?? this.opts.missions[0];
    this.select(selected ?? first?.id ?? null);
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
      b.disabled = !open;
      b.classList.toggle('locked', !open);
      b.dataset.stars = String(data.best[id]?.stars ?? 0);
    }
    for (const b of this.mapCards.values()) b.classList.toggle('locked', !data.done);
    this.render();
  }

  /** CAMPAIGN §1.1 (same rule as app/campaign.ts missionOpen): open when the mission before it has a star. */
  private unlocked(d: Readonly<CampaignData>, id: MissionId): boolean {
    const after = this.byId.get(id)?.after;
    return after === null || (after !== undefined && starsOf(d, after) > 0);
  }

  private select(id: MissionId | null): void {
    this.selected = id;
    for (const [k, b] of this.nodes) b.classList.toggle('on', k === id);
    this.render();
  }

  private render(): void {
    const m = this.opts.missions.find((x) => x.id === this.selected);
    this.card.replaceChildren();
    this.startBtn.disabled = !m || !this.data || !this.unlocked(this.data, m.id);
    if (!m) return;
    const best = this.data?.best[m.id];
    this.card.append(
      el('b', {}, `${m.label} ${m.name}`),
      el('div', { class: 'micro' }, `${m.mapName} · ${this.t('camp.waves', { n: m.waves })}`),
      ...m.goals.map((g, i) => el('div', { class: `camp-goal${best && best.mask & (1 << i) ? ' met' : ''}` }, goalText(this.t, g))),
    );
  }
}
