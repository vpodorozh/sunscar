// Mission goal chips (docs/tech/CAMPAIGN.md §2.3). OWNER: package B. FROZEN in P0: `set(goals)` and the data-testids
// goal-chip-0 / goal-chip-1. Two chips under the wave counter, in the container the flood chip uses (`.blk.tc`): icon
// and live value; green when secured (`met`), red when lost. P0 body: plain text chips.
import type { GoalView } from '../sim/types';
import './css/campaign.css';
import { el, Text } from './dom';
import { t } from './i18n';

const label = (g: GoalView): string => {
  const v = g.k === 'time' || g.k === 'boss' ? Math.floor(g.value) : g.value;
  return `${g.k.toUpperCase()} ${v}/${g.target}`;
};
const aria = (g: GoalView): string => (g.k === 'combo' || g.k === 'core' ? t(`goal.${g.k}`, { n: g.target }) : g.k === 'boss' || g.k === 'time' ? t(`goal.${g.k}`, { t: g.target }) : t(`goal.${g.k}`, { n: g.target }));

export class MissionChips {
  readonly root: HTMLElement;
  private readonly chips: { node: HTMLElement; text: Text }[] = [];
  private lastKey = '';

  constructor(host: HTMLElement) {
    this.root = el('div', { class: 'mission-chips hidden', 'data-testid': 'mission-chips' });
    for (let i = 0; i < 2; i++) {
      const node = el('div', { class: 'goal-chip', 'data-testid': `goal-chip-${i}`, role: 'status' });
      const span = el('span', { class: 'num' });
      node.append(span);
      this.chips.push({ node, text: new Text(span) });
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
      c.text.set(label(g));
      c.node.dataset.state = g.state;
      c.node.dataset.goal = g.k;
    });
    const key = `${goals[0].k}:${goals[0].target}|${goals[1].k}:${goals[1].target}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      goals.forEach((g, i) => this.chips[i]!.node.setAttribute('aria-label', aria(g)));
    }
  }

  dispose(): void { this.root.remove(); }
}
