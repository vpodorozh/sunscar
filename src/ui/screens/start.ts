// Start screen. Slots (top to bottom): modes (below title), resume (above START), campaign (in START's row, after it;
// CAMPAIGN §2.1), daily, meta, footer.
import { t } from '../i18n';
import { flags } from '../../app/profile';
import { el, elHtml, Text } from '../dom';
import { legendLine } from './legend';
import { SlotMap, type ScreenHandle } from './slots';

export const START_SLOTS = ['resume', 'modes', 'daily', 'meta', 'footer', 'campaign'] as const;
export type StartSlot = (typeof START_SLOTS)[number];

/** Portrait-only nudge on the start screen; dismissal is remembered in `flags.rotateHintSeen`. */
function rotateHint(): HTMLElement {
  const chip = elHtml('button', { class: 'rotate-hint', 'data-testid': 'rotate-hint' }, `${t('start.rotate')} <b aria-label="${t('start.dismiss')}">✕</b>`);
  const sync = () => chip.classList.toggle('hidden', flags.get().rotateHintSeen);
  sync();
  flags.subscribe(sync);
  chip.addEventListener('click', () => flags.update((f) => { f.rotateHintSeen = true; }));
  return chip;
}

export class StartScreen implements ScreenHandle<StartSlot> {
  readonly root: HTMLElement;
  private readonly slots = new SlotMap<StartSlot>('start', START_SLOTS);
  private readonly kicker: Text;

  constructor(onStart: () => void) {
    this.root = el('div', { class: 'screen start' });
    const startBtn = elHtml('button', { class: 'big', 'data-testid': 'start-button' }, `${t('start.start')} <kbd>SPACE</kbd>`);
    startBtn.addEventListener('click', () => onStart());
    const s = (id: StartSlot) => this.slots.get(id);
    // CAMPAIGN §2.1: START and the `campaign` slot share one row (START first in focus order; no extra height)
    const row = el('div', { class: 'start-row' });
    row.append(startBtn, s('campaign'));
    const kicker = el('div', { class: 'kicker micro', 'data-testid': 'start-kicker' }, t('start.kicker'));
    this.kicker = new Text(kicker);
    this.root.append(
      kicker,
      el('h1', {}, 'SUNSCAR'),
      s('modes'),
      el('div', { class: 'rule' }),
      s('resume'),
      row,
      s('daily'),
      s('meta'),
      ...legendLine(),
      rotateHint(),
      s('footer'),
    );
  }

  slot(id: StartSlot): HTMLElement { return this.slots.get(id); }

  /** Kicker line for the run START will play (mode / daily / challenge): its wave count, or none. */
  setWaves(n: number | null): void { this.kicker.set(n ? t('start.kickerWaves', { n }) : t('start.kicker')); }

  setVisible(on: boolean): void { this.root.classList.toggle('hidden', !on); }
}
