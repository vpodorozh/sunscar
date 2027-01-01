// Rivals board (PHASE4 §P4-C): verified results from friends' replay links, grouped per daily and per map. DOM only;
// the feature (features/replay.ts) owns opening, key capture and focus return. Entries are sanitized slice data
// (ids, bounded numbers) and are rendered with el()/textContent only.
import { t } from './i18n';
import { mapName, runLabel } from './names';
import type { RivalEntry, RivalsData } from '../app/slices/rivals';
import { groupRivals } from '../app/slices/rivals';
import { MAP_IDS, type MapId } from '../sim/ids';
import { weekOfIndex } from '../app/rotation';
import { el } from './dom';
import { formatScore } from './scoreCard';
import './css/rivals.css';

export interface RivalsBoardDeps {
  onClose(): void;
  onBeat(e: RivalEntry): void;
}

function groupTitle(key: string): string {
  if (key.startsWith('daily:')) return t('replay.daily', { n: Number(key.slice(6)) + 1 });
  if (key.startsWith('op:')) return t('replay.operation', { week: weekOfIndex(Number(key.slice(3))) });
  const map = key.slice(4);
  if (map === 'gen') return mapName('gen'); // P4-F: every generated map shares one group
  return (MAP_IDS as readonly string[]).includes(map) ? mapName(map as MapId) : map.toUpperCase();
}

const day = (at: number): string => (at > 0 ? new Date(at).toISOString().slice(0, 10) : '');

export class RivalsBoard {
  readonly root: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly body: HTMLElement;
  private readonly closeBtn: HTMLButtonElement;

  constructor(private readonly deps: RivalsBoardDeps) {
    this.root = el('div', { class: 'screen rivals-layer hidden' });
    this.panel = el('div', { class: 'rv-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'rv-title', 'data-testid': 'rivals-panel' });
    const head = el('div', { class: 'rv-head' });
    const titles = el('div');
    titles.append(el('h2', { id: 'rv-title' }, t('rivals.title')), el('div', { class: 'micro' }, t('rivals.sub')));
    this.closeBtn = el('button', { class: 'ghost', 'data-testid': 'rivals-close' }, t('rivals.close'));
    this.closeBtn.addEventListener('click', () => deps.onClose());
    head.append(titles, this.closeBtn);
    this.body = el('div', { class: 'rv-body' });
    this.panel.append(head, this.body);
    this.root.append(this.panel);
    this.root.addEventListener('click', (e) => { if (e.target === this.root) deps.onClose(); });
  }

  render(d: Readonly<RivalsData>): void {
    const groups = groupRivals(d as RivalsData);
    if (groups.length === 0) {
      this.body.replaceChildren(el('p', { class: 'rv-empty micro', 'data-testid': 'rivals-empty' }, t('rivals.empty')));
      return;
    }
    const nodes: HTMLElement[] = [];
    for (const g of groups) {
      const sec = el('section', { class: 'rv-group', 'data-testid': `rivals-group-${g.key.replace(':', '-')}` });
      sec.append(el('h3', { class: 'micro' }, groupTitle(g.key)));
      const list = el('ol', { class: 'rv-list' });
      for (const e of g.entries) {
        const li = el('li', { class: 'rv-row', 'data-testid': 'rivals-entry' });
        const score = formatScore(e.score);
        const info = el('span', { class: 'rv-info micro' },
          `${runLabel(e.length, e.difficulty, e.mutators, e.perks)} · ${day(e.at)}`);
        li.append(
          el('b', { class: 'num rv-score' }, score),
          el('span', { class: 'rv-grade' }, e.grade),
          el('span', { class: 'micro rv-end' }, e.won ? t('rivals.won') : t('rivals.fell', { n: e.wave })),
          info,
        );
        if (e.code) {
          const beat = el('button', { class: 'ghost rv-beat', 'aria-label': t('replay.beatScore', { score }) }, t('replay.beat'));
          beat.addEventListener('click', () => this.deps.onBeat(e));
          li.append(beat);
        }
        list.append(li);
      }
      sec.append(list);
      nodes.push(sec);
    }
    this.body.replaceChildren(...nodes);
  }

  focus(): void { this.closeBtn.focus(); }

  setVisible(on: boolean): void { this.root.classList.toggle('hidden', !on); }
}

/** The start-screen entry button (meta slot). */
export function rivalsButton(): HTMLButtonElement {
  return el('button', { class: 'ghost rv-open', 'data-testid': 'rivals-open', 'aria-haspopup': 'dialog' }, t('rivals.title'));
}
