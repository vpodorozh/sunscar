// Mission result block and NEXT button (docs/tech/CAMPAIGN.md §2.4). OWNER: package B. FROZEN in P0:
// `MissionResult.show({ stars, goals, cores, unlocked }, animate)`, `NextButton` with `onNext()`, and the data-testids
// mission-stars / next-button. Three stars stamp in one after another, then the goal rows (icon, the run's value, tick
// or cross), `+N` Cores and, on the first win of mission 9, the three unlocked map cards. While a result is shown, MENU
// continues to the campaign screen (the feature remembers the mission as `last`).
import type { GoalView, MapId } from '../sim/types';
import { el, elHtml } from './dom';
import { t } from './i18n';
import { icon } from './icons/goals';
import { goalLabel, goalTarget, goalValue } from './missionHud';
import { mapName } from './names';

export interface MissionResultView {
  stars: 0 | 1 | 2 | 3;
  goals: readonly [GoalView, GoalView];
  /** Cores this result paid (first-time stars, completion). */
  cores: number;
  /** Reward maps unlocked by this run (first win of mission 9), else []. */
  unlocked: readonly MapId[];
}

const openCampaign = (): void => { document.querySelector<HTMLButtonElement>('[data-testid="campaign-button"]')?.click(); };

export class MissionResult {
  readonly root: HTMLElement;
  private menu: Element | null = null;

  constructor() {
    this.root = el('div', { class: 'mission-result hidden', 'data-testid': 'mission-stars' });
  }

  show(v: MissionResultView, animate: boolean): void {
    this.root.classList.remove('hidden');
    this.root.classList.toggle('animate', animate);
    this.root.dataset.stars = String(v.stars);
    const stars = elHtml('div', { class: 'mr-stars', role: 'img', 'aria-label': t('camp.stars', { n: v.stars, m: 3 }) },
      [0, 1, 2].map((i) => `<i class="${i < v.stars ? 'on' : ''}" style="--i:${i}">${icon('star')}</i>`).join(''));
    const rows = v.goals.map((g, i) => {
      const met = v.stars > 0 && g.state === 'met';
      return elHtml('div', { class: `mr-goal ${met ? 'met' : 'lost'}`, 'data-goal': String(i), style: `--i:${i}`, role: 'group', 'aria-label': goalLabel(g) },
        `${icon(g.k)}<b class="num">${goalValue(g.k, g.value)}</b><small class="num">${goalTarget(g)}</small><em>${met ? '✓' : '✗'}</em>`); // static icons + sim numbers
    });
    const parts: HTMLElement[] = [stars, ...rows];
    if (v.cores > 0) parts.push(el('div', { class: 'mr-cores num' }, `+${v.cores} ◆`));
    if (v.unlocked.length) {
      const maps = el('div', { class: 'mr-maps' });
      v.unlocked.forEach((id, i) => maps.append(el('div', { class: `mr-map map-${id}`, style: `--i:${i}` }, mapName(id, undefined, true))));
      parts.push(el('div', { class: 'mr-unlocked' }, t('camp.unlocked')), maps);
    }
    this.root.replaceChildren(...parts);
    this.unhook();
    this.menu = document.querySelector('[data-testid="over-menu-button"]');
    this.menu?.addEventListener('click', openCampaign);
  }

  hide(): void {
    this.unhook();
    this.root.classList.add('hidden');
    this.root.replaceChildren();
  }

  private unhook(): void {
    this.menu?.removeEventListener('click', openCampaign);
    this.menu = null;
  }
}

export class NextButton {
  readonly root: HTMLButtonElement;

  constructor(onNext: () => void) {
    this.root = el('button', { class: 'big hidden next-button', 'data-testid': 'next-button' }, t('camp.next'));
    this.root.addEventListener('click', () => onNext());
  }

  /** Shown on a win: it is then the primary button and takes the initial focus (on a defeat RETRY keeps it). */
  setVisible(on: boolean): void {
    this.root.classList.toggle('hidden', !on);
    this.root.toggleAttribute('data-focus-initial', on);
  }
}
