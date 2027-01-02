// Victory / defeat screen. Slots: score (above the stats grid), next (first in the button row: the campaign's NEXT,
// shown on a mission win only), share (in the button row, after RETRY — never before it; MENU follows it), rewards
// (below the button row). RETRY stays the first focusable control on defeat (guardrail 1). A mission run (CAMPAIGN
// §2.4) sets the `mission` class on the root and never shows CONTINUE.
import { t } from '../i18n';
import type { Game } from '../../app/game';
import { finalWaveOf } from '../../sim/score';
import { el, Text } from '../dom';
import { formatScore } from '../scoreCard';
import { SlotMap, type ScreenHandle } from './slots';

export const OVER_SLOTS = ['score', 'rewards', 'share', 'next'] as const;
export type OverSlot = (typeof OVER_SLOTS)[number];

export class OverScreen implements ScreenHandle<OverSlot> {
  readonly root: HTMLElement;
  private readonly slots = new SlotMap<OverSlot>('over', OVER_SLOTS);
  private readonly title: Text;
  private readonly kicker: Text;
  private readonly stats: HTMLElement;
  private readonly continueBtn: HTMLButtonElement;

  constructor(private readonly game: Game) {
    this.root = el('div', { class: 'screen over hidden', 'data-testid': 'gameover' });
    const kicker = el('div', { class: 'kicker micro' });
    const title = el('h2');
    this.kicker = new Text(kicker);
    this.title = new Text(title);
    this.stats = el('dl', { class: 'statgrid num' });
    const retry = el('button', { class: 'big', 'data-testid': 'retry-button' }, t('over.retry'));
    retry.addEventListener('click', () => this.game.restart());
    this.continueBtn = el('button', { class: 'big alt hidden', 'data-testid': 'continue-button' }, t('over.continue'));
    this.continueBtn.addEventListener('click', () => this.game.continueEndless());
    // B1: back to the start screen (run_end already paid out; the autosave was cleared by it)
    const menu = el('button', { class: 'ghost', 'data-testid': 'over-menu-button' }, t('menu.button'));
    menu.addEventListener('click', () => this.game.toMenu());
    const row = el('div', { class: 'btns' });
    row.append(this.slots.get('next'), this.continueBtn, retry, this.slots.get('share'), menu);
    this.root.append(kicker, title, el('div', { class: 'rule' }), this.slots.get('score'), this.stats, row, this.slots.get('rewards'));
  }

  slot(id: OverSlot): HTMLElement { return this.slots.get(id); }

  /** Show/hide; fills the texts and the stats grid when shown. */
  setVisible(on: boolean): void {
    this.root.classList.toggle('hidden', !on);
    const s = this.game.state;
    this.root.classList.toggle('won', s.phase === 'won');
    this.root.classList.toggle('mission', s.mission !== undefined); // CAMPAIGN §2.4
    if (!on) return;
    const won = s.phase === 'won';
    this.kicker.set(won ? t('over.cleared', { n: s.wave }) : s.endless ? t('over.fell', { n: s.wave }) : t('over.fellOf', { n: s.wave, m: finalWaveOf(s) }));
    this.title.set(t(won ? 'over.victory' : 'over.fallen'));
    this.continueBtn.classList.toggle('hidden', !won || s.mission !== undefined); // mission: no endless continuation
    this.renderStats();
  }

  /** The stats grid block (P1-A). When the `score` slot holds a card, the grid docks flush under it (css/score.css). */
  private renderStats(): void {
    const s = this.game.state;
    this.stats.classList.toggle('with-score', this.slots.get('score').childElementCount > 0);
    const st = s.stats;
    const cell = (k: string, v: string | number) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    this.stats.innerHTML = cell(t('stat.wave'), s.wave) + cell(t('stat.kills'), st.kills) + cell(t('stat.combo'), `×${s.combo.best}`)
      + cell(t('stat.earned'), st.earned) + cell(t('stat.damage'), formatScore(st.damageDealt)) + cell(t('stat.leaks'), st.leaks);
  }
}
