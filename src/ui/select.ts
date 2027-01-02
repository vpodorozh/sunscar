// Select strip (roadmap 2.2 / 2.5, PHASE2 §B.3): MAP · LENGTH · DIFFICULTY segmented rows, then a MUTATORS
// disclosure. Mounted in the start screen `modes` slot; START stays the one click that starts the run.
// Keyboard: Tab moves between rows, arrows move within a row (and select), Enter starts (Space reaches the global
// START shortcut). Mutator toggles take Space / Enter themselves.
import { formatNumber, t } from './i18n';
import type { Medal } from '../app/bus';
import type { LastRunData } from '../app/slices/lastRun';
import type { DifficultyId, LengthId, MapId, MutatorId } from '../sim/ids';
import { el, elHtml } from './dom';
import { CAMPAIGN_MAPS } from '../app/arsenal';
import { icon } from './icons/goals';
import { MedalBadge } from './medals';
import './css/select.css';

export interface SelectOption<T extends string> { id: T; name: string; sub?: string }
export interface MutatorOption { id: MutatorId; name: string; glyph: string; scoreMult: number }

export interface SelectStripOptions {
  maps: SelectOption<MapId>[];
  lengths: SelectOption<LengthId>[];
  difficulties: SelectOption<DifficultyId>[];
  mutators: MutatorOption[];
  value: LastRunData;
  /** Mutators shown as toggles (unlock gate), re-read on refresh(). */
  isAvailable(id: MutatorId): boolean;
  /** Maps shown (unlock gate, P3-0), re-read on refresh(); absent = all. */
  isMapAvailable?(id: MapId): boolean;
  medal(map: MapId, length: LengthId, difficulty: DifficultyId): Medal | null;
  onChange(v: LastRunData): void;
  /** Enter on a row: press START. */
  onStart(): void;
}

type RowKey = 'map' | 'length' | 'difficulty';

const fmtMult = (m: number) => `×${formatNumber(m, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export class SelectStrip {
  readonly root: HTMLElement;
  private value: LastRunData;
  private readonly rows: Record<RowKey, HTMLButtonElement[]> = { map: [], length: [], difficulty: [] };
  private readonly badges: { diff: DifficultyId; badge: MedalBadge }[] = [];
  private readonly mutBtns = new Map<MutatorId, HTMLButtonElement>();
  private readonly disclosure: HTMLButtonElement;
  private readonly discLabel: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly backdrop: HTMLElement;
  private readonly note: HTMLElement;
  /** CAMPAIGN §2.1: the `+3` lock chip at the end of the MAP row while the reward maps are locked. */
  private readonly teaser: HTMLButtonElement;

  constructor(private readonly o: SelectStripOptions) {
    this.value = { ...o.value, mutators: [...o.value.mutators] };
    this.root = el('div', { class: 'sel', 'data-testid': 'select-strip' });
    const grid = el('div', { class: 'sel-grid' });
    grid.append(
      this.row('map', t('select.map'), o.maps),
      this.row('length', t('select.length'), o.lengths),
      this.row('difficulty', t('select.difficulty'), o.difficulties),
    );
    // outside the segment group: not a radio, and LB / RB cycling never lands on it
    this.teaser = elHtml('button', { type: 'button', class: 'sel-teaser', 'data-testid': 'map-teaser', 'aria-label': `${t('camp.title')} +${CAMPAIGN_MAPS.length} ${t('camp.locked')}` },
      `${icon('lock')}<b>+${CAMPAIGN_MAPS.length}</b>`);
    this.teaser.addEventListener('click', () => document.querySelector<HTMLButtonElement>('[data-testid="campaign-button"]')?.click());
    this.teaser.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') e.stopPropagation(); });
    grid.querySelector('.sel-map')!.append(this.teaser);

    this.disclosure = el('button', {
      class: 'sel-disc', type: 'button', 'data-testid': 'select-mutators', 'aria-expanded': 'false', 'aria-controls': 'sel-mut-panel',
    });
    this.discLabel = el('span');
    this.disclosure.append(el('b', { 'aria-hidden': 'true' }, '+'), this.discLabel);
    this.disclosure.addEventListener('click', () => this.setOpen(this.disclosure.getAttribute('aria-expanded') !== 'true'));
    this.disclosure.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') { e.stopPropagation(); } // native click toggles; not START
    });
    this.note = el('span', { class: 'sel-note micro' }, t('select.noMedals'));
    const discRow = el('div', { class: 'sel-discrow' });
    discRow.append(this.disclosure, this.note);
    grid.append(discRow);

    this.backdrop = el('div', { class: 'sel-backdrop hidden' });
    this.backdrop.addEventListener('click', () => this.setOpen(false));
    this.panel = el('div', { class: 'sel-panel hidden', id: 'sel-mut-panel', role: 'group', 'aria-label': t('arsenal.mutators') });
    const list = el('div', { class: 'sel-mutlist' });
    for (const m of o.mutators) list.append(this.mutatorToggle(m));
    const done = el('button', { class: 'sel-done', type: 'button', 'data-testid': 'select-mutators-done' }, t('common.done'));
    done.addEventListener('click', () => this.setOpen(false));
    done.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') e.stopPropagation(); });
    this.panel.append(el('div', { class: 'sel-panel-h micro' }, t('arsenal.mutators')), list, done);
    this.panel.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); this.setOpen(false, true); }
    });
    this.root.append(grid, this.backdrop, this.panel);
    this.refresh();
  }

  get(): LastRunData { return { ...this.value, mutators: [...this.value.mutators] }; }

  /** Replace the shown value (no onChange). */
  set(v: LastRunData): void {
    this.value = { ...v, mutators: [...v.mutators] };
    this.refresh();
  }

  /** Re-sync selection, medals, unlocks and the mutator summary. */
  refresh(): void {
    const v = this.value;
    const sel: Record<RowKey, string> = { map: v.map, length: v.length, difficulty: v.difficulty };
    for (const key of Object.keys(this.rows) as RowKey[]) {
      for (const b of this.rows[key]) {
        const on = b.dataset.id === sel[key];
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      }
      if (!this.rows[key].some((b) => b.tabIndex === 0) && this.rows[key][0]) this.rows[key][0].tabIndex = 0;
    }
    for (const b of this.rows.map) b.hidden = this.o.isMapAvailable ? !this.o.isMapAvailable(b.dataset.id as MapId) : false;
    this.teaser.hidden = !this.o.isMapAvailable || CAMPAIGN_MAPS.every((id) => this.o.isMapAvailable!(id));
    // a long MAP row gets a wider strip (one line on desktop and Deck, two lines of five on phone portrait)
    this.root.classList.toggle('wide', this.rows.map.filter((b) => !b.hidden).length > 7);
    for (const { diff, badge } of this.badges) {
      badge.setTestId(`medal-${v.map}-${v.length}-${diff}`);
      badge.set(this.o.medal(v.map, v.length, diff));
    }
    let mult = 1;
    let shown = 0;
    for (const m of this.o.mutators) {
      const b = this.mutBtns.get(m.id)!;
      const avail = this.o.isAvailable(m.id);
      b.hidden = !avail;
      if (avail) shown++;
      const on = v.mutators.includes(m.id);
      b.setAttribute('aria-pressed', String(on));
      if (on) mult *= m.scoreMult;
    }
    const n = v.mutators.length;
    this.discLabel.textContent = n ? `${t('arsenal.mutators')} ${n} · ${fmtMult(mult)}` : t('arsenal.mutators');
    this.disclosure.classList.toggle('on', n > 0);
    this.disclosure.hidden = shown === 0 && n === 0;
    this.note.hidden = n === 0;
  }

  isOpen(): boolean { return this.disclosure.getAttribute('aria-expanded') === 'true'; }

  setOpen(open: boolean, focusBack = true): void {
    this.disclosure.setAttribute('aria-expanded', String(open));
    this.panel.classList.toggle('hidden', !open);
    this.backdrop.classList.toggle('hidden', !open);
    if (open) {
      this.refresh();
      const first = [...this.mutBtns.values()].find((b) => !b.hidden);
      first?.focus();
    } else if (focusBack) {
      this.disclosure.focus({ preventScroll: true });
    }
  }

  private emit(): void {
    this.refresh();
    this.o.onChange(this.get());
  }

  private row<T extends string>(key: RowKey, label: string, opts: SelectOption<T>[]): HTMLElement {
    const row = el('div', { class: `sel-row sel-${key}${opts.length === 1 ? ' single' : ''}`, role: 'radiogroup', 'aria-label': label });
    const name = el('span', { class: 'sel-name', 'aria-hidden': 'true' }, label);
    const seg = el('div', { class: 'sel-seg' });
    const btns = this.rows[key];
    for (const opt of opts) {
      const b = el('button', { type: 'button', role: 'radio', 'data-id': opt.id, 'data-testid': `select-${key}-${opt.id}`, 'aria-checked': 'false' });
      b.append(el('span', { class: 'sel-opt' }, opt.name));
      if (opt.sub) b.append(el('small', { class: 'num' }, opt.sub));
      if (key === 'difficulty') {
        const badge = new MedalBadge(`medal-x-x-${opt.id}`);
        this.badges.push({ diff: opt.id as DifficultyId, badge });
        b.append(badge.root);
      }
      b.addEventListener('click', () => this.pick(key, opt.id));
      b.addEventListener('keydown', (e) => this.rowKey(e, key, btns.indexOf(b)));
      btns.push(b);
      seg.append(b);
    }
    row.append(name, seg);
    return row;
  }

  private pick(key: RowKey, id: string): void {
    if ((this.value as unknown as Record<string, unknown>)[key] === id) return;
    (this.value as unknown as Record<string, unknown>)[key] = id;
    this.emit();
  }

  private rowKey(e: KeyboardEvent, key: RowKey, i: number): void {
    const btns = this.rows[key];
    let j = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % btns.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + btns.length) % btns.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = btns.length - 1;
    else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      this.o.onStart();
      return;
    }
    if (j < 0) return; // Space bubbles to the global START shortcut (its preventDefault stops the radio click)
    e.preventDefault();
    e.stopPropagation(); // arrows would pan the camera
    const b = btns[j]!;
    this.pick(key, b.dataset.id!);
    b.focus();
  }

  private mutatorToggle(m: MutatorOption): HTMLButtonElement {
    const b = el('button', { type: 'button', class: 'sel-mut', 'data-testid': `mutator-${m.id}`, 'aria-pressed': 'false', 'data-id': m.id });
    b.append(el('span', { class: 'sel-glyph', 'aria-hidden': 'true' }, m.glyph), el('span', { class: 'sel-mname' }, m.name), el('small', { class: 'num' }, fmtMult(m.scoreMult)));
    b.addEventListener('click', () => {
      const set = new Set(this.value.mutators);
      if (set.has(m.id)) set.delete(m.id); else set.add(m.id);
      this.value.mutators = this.o.mutators.map((x) => x.id).filter((id) => set.has(id));
      this.emit();
    });
    b.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') { e.stopPropagation(); return; } // toggle, not START
      const list = [...this.mutBtns.values()].filter((x) => !x.hidden);
      const i = list.indexOf(b);
      let j = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % list.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + list.length) % list.length;
      if (j < 0) return;
      e.preventDefault();
      e.stopPropagation();
      list[j]!.focus();
    });
    this.mutBtns.set(m.id, b);
    return b;
  }
}
