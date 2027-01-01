// Rivals board (PHASE4 §P4-C): verified results from friends' replay links, grouped per daily and per map. DOM only;
// the feature (features/replay.ts) owns opening, key capture and focus return. Entries are sanitized slice data
// (ids, bounded numbers) and are rendered with el()/textContent only.
import type { RivalEntry, RivalsData } from '../app/slices/rivals';
import { groupRivals } from '../app/slices/rivals';
import { getMap } from '../sim/map';
import { GEN_LABEL } from '../sim/mapgen';
import { MAP_IDS, type MapId } from '../sim/ids';
import { el } from './dom';
import { formatScore } from './scoreCard';
import './css/rivals.css';

const S = {
  open: 'RIVALS',
  title: 'RIVALS',
  sub: 'VERIFIED RUNS FROM REPLAY LINKS',
  empty: 'NO RIVALS YET. OPEN A FRIEND\u2019S REPLAY LINK: ONCE IT VERIFIES, THE RUN LANDS HERE.',
  close: 'CLOSE',
  beat: 'BEAT IT',
  daily: (n: number) => `DAILY #${n + 1}`,
  won: 'WON',
  fell: (w: number) => `FELL W${w}`,
  beatLabel: (score: string) => `Beat ${score}`,
} as const;

export interface RivalsBoardDeps {
  onClose(): void;
  onBeat(e: RivalEntry): void;
}

function groupTitle(key: string): string {
  if (key.startsWith('daily:')) return S.daily(Number(key.slice(6)));
  const map = key.slice(4);
  if (map === 'gen') return GEN_LABEL; // P4-F: every generated map shares one group
  return (MAP_IDS as readonly string[]).includes(map) ? getMap(map as MapId).name : map.toUpperCase();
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
    titles.append(el('h2', { id: 'rv-title' }, S.title), el('div', { class: 'micro' }, S.sub));
    this.closeBtn = el('button', { class: 'ghost', 'data-testid': 'rivals-close' }, S.close);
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
      this.body.replaceChildren(el('p', { class: 'rv-empty micro', 'data-testid': 'rivals-empty' }, S.empty));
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
          `${e.length.toUpperCase()} · ${e.difficulty.toUpperCase()}${e.mutators.length ? ` · ${e.mutators.join(' ').toUpperCase()}` : ''}${e.perks.length ? ` · PERKS ${e.perks.join(' ').toUpperCase()}` : ''} · ${day(e.at)}`);
        li.append(
          el('b', { class: 'num rv-score' }, score),
          el('span', { class: 'rv-grade' }, e.grade),
          el('span', { class: 'micro rv-end' }, e.won ? S.won : S.fell(e.wave)),
          info,
        );
        if (e.code) {
          const beat = el('button', { class: 'ghost rv-beat', 'aria-label': S.beatLabel(score) }, S.beat);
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
  return el('button', { class: 'ghost rv-open', 'data-testid': 'rivals-open', 'aria-haspopup': 'dialog' }, S.open);
}
