// Daily Strike entry and challenge chip (start screen `daily` slot). DOM only: data comes from features/daily.ts and
// features/challenge.ts.
import { MUTATORS } from '../sim/data/mutators';
import { t, td } from './i18n';
import { dayIndex, dayOfIndex } from '../app/rotation';
import type { DailyData } from '../app/slices/daily';
import type { DifficultyId, LengthId, MutatorId } from '../sim/types';
import { el, elHtml, Flag, Text } from './dom';
import { formatScore } from './scoreCard';
import './css/daily.css';

export const MUTATOR_GLYPHS: Record<MutatorId, string> = {
  swarm: '⁘', glass: '◇', blackout: '◼', ironclad: '⬢', nobastion: '⊘', richveins: '◈', fastforward: '»',
  airraid: '▲', twinworms: '∞', budget: '▣', overclock: '↯',
};

export const CALENDAR_DAYS = 14;

function tags(ids: readonly MutatorId[]): HTMLElement {
  const row = el('span', { class: 'dl-tags micro' });
  for (const id of ids) {
    const name = td(`mutator.${id}`, MUTATORS[id].name);
    row.append(elHtml('span', { 'data-mutator': id }, `<i aria-hidden="true">${MUTATOR_GLYPHS[id]}</i>${name}`)); // static tables
  }
  return row;
}

export interface DailyView {
  day: string;
  mutators: readonly MutatorId[];
  streak: number;
  history: DailyData['history'];
}

export class DailyPanel {
  readonly root: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly active: Flag;
  private readonly streak: Text;
  private readonly countdown: Text;
  private readonly calendar: HTMLElement;

  constructor(onStart: () => void) {
    this.root = el('div', { class: 'daily' });
    this.button = el('button', { class: 'dl-start', 'data-testid': 'daily-start' });
    this.button.addEventListener('click', onStart);
    this.active = new Flag(this.button, 'active');
    const streak = el('span', { class: 'dl-streak', 'data-testid': 'daily-streak' });
    const countdown = el('span', { class: 'num', 'data-testid': 'daily-countdown' });
    this.streak = new Text(streak);
    this.countdown = new Text(countdown);
    this.calendar = el('div', { class: 'dl-cal', 'data-testid': 'daily-calendar', role: 'list', 'aria-label': t('daily.calendar') });
    const meta = el('div', { class: 'dl-meta micro' });
    meta.append(streak, this.calendar, countdown);
    this.root.append(this.button, meta);
  }

  render(v: DailyView): void {
    const index = dayIndex(v.day);
    const done = v.history[v.day];
    const title = el('span', { class: 'dl-title' }, `${t('daily.title')} `);
    title.append(el('b', { class: 'num' }, `#${index + 1}`));
    const status = el('span', { class: 'dl-status micro num' }, done?.scored ? `${formatScore(done.score)} · ${done.grade} · ${t('daily.practice')}` : '');
    this.button.replaceChildren(title, tags(v.mutators), status);
    this.streak.set(t('daily.streak', { n: v.streak }));
    const cells: HTMLElement[] = [];
    for (let i = CALENDAR_DAYS - 1; i >= 0; i--) {
      const day = dayOfIndex(index - i);
      const e = v.history[day];
      const label = e?.scored ? t('daily.played', { day, score: formatScore(e.score), grade: e.grade }) : t('daily.notPlayed', { day });
      cells.push(el('i', { class: `${e?.scored ? 'done' : ''}${i === 0 ? ' today' : ''}`, role: 'listitem', title: label, 'aria-label': label }));
    }
    this.calendar.replaceChildren(...cells);
  }

  setCountdown(ms: number): void {
    const s = Math.max(0, Math.floor(ms / 1000));
    const p = (n: number) => String(n).padStart(2, '0');
    this.countdown.set(t('daily.next', { time: `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` }));
  }

  setActive(on: boolean): void { this.active.set(on); }
}

export interface ChallengeView { length: LengthId; difficulty: DifficultyId; mutators: readonly MutatorId[]; target?: number }

export class ChallengeChip {
  readonly root: HTMLElement;
  private readonly hidden: Flag;

  constructor(v: ChallengeView) {
    this.root = el('div', { class: 'challenge', 'data-testid': 'challenge-chip' });
    this.hidden = new Flag(this.root, 'hidden');
    const head = v.target === undefined ? t('challenge.run') : t('challenge.beat', { score: formatScore(v.target) });
    this.root.append(
      el('b', { class: 'num' }, head),
      el('span', { class: 'micro' }, `${t(`length.${v.length}`)} · ${t(`difficulty.${v.difficulty}`)}`),
      tags(v.mutators),
    );
  }

  setVisible(on: boolean): void { this.hidden.set(!on); }
}
