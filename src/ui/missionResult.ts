// Mission result block and NEXT button (docs/tech/CAMPAIGN.md §2.4). OWNER: package B. FROZEN in P0:
// `MissionResult.show({ stars, goals, cores, unlocked }, animate)`, `NextButton` with `onNext()`, and the data-testids
// mission-stars / next-button. The result goes into the over screen `rewards` slot, NEXT into the `next` slot (first
// in the button row). P0 body: plain text.
import type { GoalView, MapId } from '../sim/types';
import { el } from './dom';
import { t } from './i18n';

export interface MissionResultView {
  stars: 0 | 1 | 2 | 3;
  goals: readonly [GoalView, GoalView];
  /** Cores this result paid (first-time stars, completion). */
  cores: number;
  /** Reward maps unlocked by this run (first win of mission 9), else []. */
  unlocked: readonly MapId[];
}

export class MissionResult {
  readonly root: HTMLElement;

  constructor() {
    this.root = el('div', { class: 'mission-result hidden', 'data-testid': 'mission-stars' });
  }

  show(v: MissionResultView, animate: boolean): void {
    this.root.classList.remove('hidden');
    this.root.classList.toggle('animate', animate);
    this.root.dataset.stars = String(v.stars);
    const rows = v.goals.map((g, i) => el('div', { class: `mr-goal ${g.state}`, 'data-goal': String(i) }, `${g.k.toUpperCase()} ${g.value} ${g.state === 'met' ? '✓' : '✗'}`));
    const parts: HTMLElement[] = [el('div', { class: 'mr-stars num' }, '★'.repeat(v.stars) + '☆'.repeat(3 - v.stars)), ...rows];
    if (v.cores > 0) parts.push(el('div', { class: 'mr-cores num' }, `+${v.cores}`));
    if (v.unlocked.length) parts.push(el('div', { class: 'mr-unlocked' }, t('camp.unlocked')));
    this.root.replaceChildren(...parts);
  }

  hide(): void { this.root.classList.add('hidden'); this.root.replaceChildren(); }
}

export class NextButton {
  readonly root: HTMLButtonElement;

  constructor(onNext: () => void) {
    this.root = el('button', { class: 'big hidden', 'data-testid': 'next-button' }, t('camp.next'));
    this.root.addEventListener('click', () => onNext());
  }

  setVisible(on: boolean): void { this.root.classList.toggle('hidden', !on); }
}
