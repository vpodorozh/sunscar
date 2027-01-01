// Over-screen score card (roadmap 1.2, PHASE1 §A.4 task 4): big count-up score, grade medal, NEW BEST stamp or the
// standing best with a delta, and the per-input breakdown. Mounted by features/bests.ts in the over `score` slot.
// No buttons inside: RETRY stays the first focusable control on the over screen.
import { formatNumber, getLocale, t } from './i18n';
import type { Grade, ScoreParts } from '../sim/score';
import { el } from './dom';
import './css/score.css';

export const COUNT_UP_MS = 600;

export interface ScoreCardData {
  score: number;
  grade: Grade;
  parts: ScoreParts;
  /** Best stored before this run (null = first run for this run key). */
  previousBest: number | null;
  /** This run set (or tied a first) best. */
  isNewBest: boolean;
}

/** 48210 → "48 210" in English (narrow no-break space groups, tabular numerals in CSS); else the locale's grouping. */
export function formatScore(n: number): string {
  const v = Math.round(n);
  return getLocale() === 'en' ? formatNumber(v).replace(/,/g, '\u202F') : formatNumber(v);
}

/** "+1 250" / "−3 400" (true minus sign). */
export function formatDelta(n: number): string {
  return `${n >= 0 ? '+' : '\u2212'}${formatScore(Math.abs(n))}`;
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

export class ScoreCard {
  readonly root: HTMLElement;
  private raf = 0;

  constructor() {
    this.root = el('div', { class: 'scorecard', 'data-testid': 'score-card' });
  }

  /**
   * Render a result. `animate` false (reduced motion) shows the final state at once; otherwise the score counts up
   * over COUNT_UP_MS, then the grade and the NEW BEST stamp land. `onLand` fires once when the final state shows.
   */
  show(d: ScoreCardData, animate: boolean, onLand?: (d: ScoreCardData) => void): void {
    this.cancel();
    const r = this.root;
    r.dataset.grade = d.grade;
    r.dataset.score = String(d.score);
    r.classList.toggle('new-best', d.isNewBest);
    r.classList.remove('landed');

    const grade = el('div', { class: 'sc-grade', 'data-testid': 'score-grade', 'aria-label': `${t('score.grade')} ${d.grade}` });
    grade.append(el('small', { class: 'micro' }, t('score.grade')), el('b', {}, d.grade));

    const value = el('div', { class: 'sc-value num', 'data-testid': 'score-value' }, animate ? '0' : formatScore(d.score));
    const main = el('div', { class: 'sc-main' });
    main.append(el('small', { class: 'micro' }, t('score.score')), value);

    const line = el('div', { class: 'sc-line micro num' });
    if (d.isNewBest) {
      line.append(el('span', { class: 'sc-stamp', 'data-testid': 'score-newbest' }, t('score.newBest')));
      if (d.previousBest !== null) line.append(el('span', { class: 'sc-delta up' }, formatDelta(d.score - d.previousBest)));
    } else if (d.previousBest !== null) {
      const best = el('span', { class: 'sc-best', 'data-testid': 'score-best' });
      best.textContent = `${t('score.best')} ${formatScore(d.previousBest)}`;
      const delta = d.score - d.previousBest;
      line.append(best, el('span', { class: 'sc-delta down' }, delta === 0 ? t('score.tied') : formatDelta(delta)));
    }
    main.append(line);

    const parts = el('div', { class: 'sc-parts micro num', 'data-testid': 'score-parts' });
    for (const k of ['waves', 'core', 'early', 'combo', 'win'] as const satisfies readonly (keyof ScoreParts)[]) {
      if (d.parts[k] <= 0) continue;
      const p = el('span');
      p.append(document.createTextNode(`${t(`score.${k}`)} `), el('b', {}, formatScore(d.parts[k])));
      parts.append(p);
    }

    r.replaceChildren(grade, main, parts);

    const land = () => {
      value.textContent = formatScore(d.score);
      r.classList.add('landed');
      onLand?.(d);
    };
    if (!animate || d.score <= 0) { land(); return; }
    const t0 = performance.now();
    const tickFn = (now: number) => {
      const t = Math.min(1, (now - t0) / COUNT_UP_MS);
      value.textContent = formatScore(d.score * easeOut(t));
      if (t < 1) this.raf = requestAnimationFrame(tickFn);
      else { this.raf = 0; land(); }
    };
    this.raf = requestAnimationFrame(tickFn);
  }

  clear(): void {
    this.cancel();
    this.root.replaceChildren();
    this.root.classList.remove('landed', 'new-best');
    delete this.root.dataset.grade;
    delete this.root.dataset.score;
  }

  private cancel(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}
