// Medal marks (PHASE2 §B.3): the small badge on select-strip cells and the stamp in the over screen `rewards` slot.
import { t } from './i18n';
import type { Medal } from '../app/bus';
import { el } from './dom';
import './css/medals.css';

/** Square badge: outline = win, filled = flawless, hidden when none. Keeps its element; call set() to update. */
export class MedalBadge {
  readonly root: HTMLElement;
  private last: Medal | null | undefined = undefined;
  constructor(testid: string) {
    this.root = el('span', { class: 'medal-badge', 'data-testid': testid, role: 'img' });
    this.set(null);
  }
  set(m: Medal | null): void {
    if (m === this.last) return;
    this.last = m;
    this.root.dataset.medal = m ?? 'none';
    this.root.setAttribute('aria-label', t(m ? `medal.${m}Label` : 'medal.none'));
  }
  setTestId(id: string): void { this.root.dataset.testid = id; }
}

/** Over-screen stamp: "MEDAL · SKIRMISH · VETERAN · FLAWLESS". */
export class MedalStamp {
  readonly root: HTMLElement;
  private readonly label: HTMLElement;
  private readonly cell: HTMLElement;
  constructor() {
    this.root = el('div', { class: 'medal-stamp', 'data-testid': 'medal-stamp', role: 'status' });
    const badge = el('span', { class: 'medal-badge lg', 'aria-hidden': 'true' });
    this.label = el('b');
    this.cell = el('span', { class: 'micro' });
    this.root.append(badge, this.label, this.cell);
  }
  show(medal: Medal, cellLabel: string, upgraded: boolean, animate: boolean): void {
    (this.root.firstElementChild as HTMLElement).dataset.medal = medal;
    this.root.dataset.medal = medal;
    this.label.textContent = `${t(upgraded ? 'medal.upgraded' : 'medal.new')} · ${t(`medal.${medal}`)}`;
    this.cell.textContent = cellLabel;
    this.root.classList.toggle('anim', animate);
  }
}
