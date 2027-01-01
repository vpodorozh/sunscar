// Start screen. Slots (top to bottom): modes (below title), resume (above START), daily, meta, footer.
import { flags } from '../../app/profile';
import { el } from '../dom';
import { legendLine } from './legend';
import { SlotMap, type ScreenHandle } from './slots';

export const START_SLOTS = ['resume', 'modes', 'daily', 'meta', 'footer'] as const;
export type StartSlot = (typeof START_SLOTS)[number];

/** Portrait-only nudge on the start screen; dismissal is remembered in `flags.rotateHintSeen`. */
function rotateHint(): HTMLElement {
  const chip = el('button', { class: 'rotate-hint', 'data-testid': 'rotate-hint' }, 'ROTATE FOR A WIDER VIEW <b aria-label="Dismiss">✕</b>');
  const sync = () => chip.classList.toggle('hidden', flags.get().rotateHintSeen);
  sync();
  flags.subscribe(sync);
  chip.addEventListener('click', () => flags.update((f) => { f.rotateHintSeen = true; }));
  return chip;
}

export class StartScreen implements ScreenHandle<StartSlot> {
  readonly root: HTMLElement;
  private readonly slots = new SlotMap<StartSlot>('start', START_SLOTS);

  constructor(onStart: () => void) {
    this.root = el('div', { class: 'screen start' });
    const startBtn = el('button', { class: 'big', 'data-testid': 'start-button' }, 'START <kbd>SPACE</kbd>');
    startBtn.addEventListener('click', () => onStart());
    const s = (id: StartSlot) => this.slots.get(id);
    this.root.append(
      el('div', { class: 'kicker micro' }, 'FORTRESS DEFENSE · 20 WAVES'),
      el('h1', {}, 'SUNSCAR'),
      s('modes'),
      el('div', { class: 'rule' }),
      s('resume'),
      startBtn,
      s('daily'),
      s('meta'),
      ...legendLine(),
      rotateHint(),
      s('footer'),
    );
  }

  slot(id: StartSlot): HTMLElement { return this.slots.get(id); }

  setVisible(on: boolean): void { this.root.classList.toggle('hidden', !on); }
}
