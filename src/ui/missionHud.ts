// Mission goal chips (docs/tech/CAMPAIGN.md §2.3). OWNER: package B. FROZEN in P0: `set(goals)` and the data-testids
// goal-chip-0 / goal-chip-1. Two chips under the wave counter, in the container the flood chip uses (`.blk.tc`): icon,
// live value and the target; green when secured (`met`), red when lost. Also installs the campaign icon sprite and
// makes the start-screen CAMPAIGN button pulse while the campaign is untouched (§2.1).
import type { GoalView } from '../sim/types';
import './css/campaign.css';
import { el, elHtml, Text } from './dom';
import { t } from './i18n';
import { icon, installGoalSprite } from './icons/goals';

const clockText = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const isTime = (k: GoalView['k']) => k === 'time' || k === 'boss';
/** A goal number as shown on screen: m:ss for the two clocks. */
export const goalValue = (k: GoalView['k'], v: number): string => (isTime(k) ? clockText(v) : String(Math.floor(v)));
export const goalTarget = (g: GoalView): string => `${g.k === 'combo' || g.k === 'core' ? '≥' : '≤'}${goalValue(g.k, g.target)}`;
export const goalLabel = (g: GoalView): string => (g.k === 'combo' || g.k === 'core' ? t(`goal.${g.k}`, { n: g.target })
  : g.k === 'boss' || g.k === 'time' ? t(`goal.${g.k}`, { t: clockText(g.target) }) : t(`goal.${g.k}`, { n: g.target }));

function pulseWhileNew(): void {
  const b = document.querySelector<HTMLElement>('[data-testid="campaign-button"]');
  if (!b) return;
  const sync = () => b.classList.toggle('pulse', /★ 0\//.test(b.textContent ?? ''));
  new MutationObserver(sync).observe(b, { childList: true, characterData: true, subtree: true });
  sync();
}

export class MissionChips {
  readonly root: HTMLElement;
  private readonly chips: { node: HTMLElement; ico: HTMLElement; value: Text; target: Text }[] = [];
  private lastKey = '';

  constructor(host: HTMLElement) {
    installGoalSprite();
    pulseWhileNew();
    this.root = el('div', { class: 'mission-chips hidden', 'data-testid': 'mission-chips' });
    for (let i = 0; i < 2; i++) {
      const node = el('div', { class: 'goal-chip', 'data-testid': `goal-chip-${i}`, role: 'status' });
      const ico = elHtml('span', { class: 'gc-ico' }, '');
      const value = el('b', { class: 'num' });
      const target = el('small', { class: 'num' });
      node.append(ico, value, target);
      this.chips.push({ node, ico, value: new Text(value), target: new Text(target) });
      this.root.append(node);
    }
    host.append(this.root);
  }

  /** Live goals (Snapshot.mission.goals), or null outside a mission (hides the chips). */
  set(goals: readonly [GoalView, GoalView] | null): void {
    this.root.classList.toggle('hidden', goals === null);
    if (!goals) return;
    goals.forEach((g, i) => {
      const c = this.chips[i]!;
      c.value.set(goalValue(g.k, g.value));
      if (c.node.dataset.state !== g.state) c.node.dataset.state = g.state;
    });
    const key = `${goals[0].k}:${goals[0].target}|${goals[1].k}:${goals[1].target}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    goals.forEach((g, i) => {
      const c = this.chips[i]!;
      c.node.dataset.goal = g.k;
      c.ico.innerHTML = icon(g.k);
      c.target.set(goalTarget(g));
      c.node.setAttribute('aria-label', goalLabel(g));
    });
  }

  dispose(): void { this.root.remove(); }
}
