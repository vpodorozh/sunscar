// Weekly Operation card (start screen `daily` slot, below the Daily Strike). DOM only: data from
// features/operations.ts.
import { monthName, t } from './i18n';
import type { OpMedals } from '../app/slices/rotation';
import type { LengthId } from '../sim/types';
import { el, Flag, Text } from './dom';
import './css/operations.css';

export interface OperationView {
  week: string;
  current: boolean;
  /** No older week to step back to. */
  first: boolean;
  rule: string;
  effect: string;
  map: string;
  length: LengthId;
  difficulty: 'veteran' | 'scorched';
  mutator: string;
  medals: OpMedals;
  /** 'YYYY-MM' of the shown week, and its Scorched Month progress. */
  month: string;
  badge: { done: number; total: number; earned: boolean };
}

export interface OperationActions { start(): void; step(delta: -1 | 1): void; difficulty(): void }

const MARK = { win: ['◆', 'op.cleared'], flawless: ['★', 'op.flawless'] } as const;

export class OperationsPanel {
  readonly root: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly prev: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly diff: HTMLButtonElement;
  private readonly countdown: Text;
  private readonly active: Flag;

  constructor(on: OperationActions) {
    this.root = el('div', { class: 'operation' });
    const button = (cls: string, testid: string, fn: () => void, label?: string) => {
      const b = el('button', { class: cls, 'data-testid': testid, ...(label ? { 'aria-label': label } : {}) });
      b.addEventListener('click', fn);
      return b;
    };
    this.button = button('op-start', 'op-start', () => on.start());
    this.active = new Flag(this.button, 'active');
    this.prev = button('op-nav', 'op-prev', () => on.step(-1), t('op.prev'));
    this.next = button('op-nav', 'op-next', () => on.step(1), t('op.next'));
    this.prev.textContent = '‹';
    this.next.textContent = '›';
    this.diff = button('op-diff micro', 'op-difficulty', () => on.difficulty());
    const countdown = el('span', { class: 'micro num', 'data-testid': 'op-countdown' });
    this.countdown = new Text(countdown);
    const meta = el('div', { class: 'op-meta' });
    meta.append(this.prev, this.diff, this.next, countdown);
    this.root.append(this.button, meta);
  }

  render(v: OperationView): void {
    const title = el('span', { class: 'op-title' }, `${t('op.title')} `);
    title.append(el('b', {}, v.rule));
    const tags = el('span', { class: 'micro' }, `${v.week.slice(5)} · ${v.map} · ${t(`length.${v.length}`)} · ${v.mutator}`);
    const effect = el('span', { class: 'op-effect micro' }, v.effect);
    const medal = v.medals[v.difficulty];
    const status = el('span', { class: 'op-status micro num', 'data-testid': 'op-status' }, medal ? `${MARK[medal][0]} ${t(MARK[medal][1])} · ` : '');
    const scorched = `${t('difficulty.scorched')} ${monthName(Number(v.month.slice(5)))}`;
    const progress = v.badge.earned ? `★ ${scorched}` : `${scorched} ${v.badge.done}/${v.badge.total}`;
    status.append(el('span', { class: v.badge.earned ? 'earned' : '', 'data-testid': 'op-badge' }, progress));
    this.button.replaceChildren(title, tags, effect, status);
    this.button.dataset.week = v.week;
    this.diff.textContent = t(`difficulty.${v.difficulty}`);
    this.diff.setAttribute('aria-pressed', String(v.difficulty === 'scorched'));
    this.diff.setAttribute('aria-label', t('op.difficulty', { name: t(`difficulty.${v.difficulty}`) }));
    this.prev.disabled = v.first;
    this.next.disabled = v.current;
  }

  setCountdown(ms: number): void {
    const h = Math.max(0, Math.floor(ms / 3_600_000));
    this.countdown.set(h >= 24 ? t('op.nextDays', { d: Math.floor(h / 24), h: h % 24 }) : t('op.nextHours', { h, m: Math.floor(ms / 60_000) % 60 }));
  }

  setActive(on: boolean): void { this.active.set(on); }
}
