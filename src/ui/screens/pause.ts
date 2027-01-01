// Pause screen. Slots (top to bottom): settings (below RESUME/RESTART), footer (last).
import type { Game } from '../../app/game';
import { el, elHtml, Text } from '../dom';
import { legends } from './legend';
import { SlotMap, type ScreenHandle } from './slots';

export const PAUSE_SLOTS = ['settings', 'footer'] as const;
export type PauseSlot = (typeof PAUSE_SLOTS)[number];

export class PauseScreen implements ScreenHandle<PauseSlot> {
  readonly root: HTMLElement;
  private readonly slots = new SlotMap<PauseSlot>('pause', PAUSE_SLOTS);
  private readonly seedTxt: Text;

  constructor(private readonly game: Game) {
    this.root = el('div', { class: 'screen pause hidden' });
    const resume = elHtml('button', { class: 'big', 'data-testid': 'resume-button' }, 'RESUME <kbd>P</kbd>');
    resume.addEventListener('click', () => this.game.pause(false));
    const restart = el('button', { class: 'ghost', 'data-testid': 'restart-button' }, 'RESTART');
    restart.addEventListener('click', () => this.game.restart());
    const seed = el('div', { class: 'micro seed num' });
    this.seedTxt = new Text(seed);
    const btns = el('div', { class: 'btns' });
    btns.append(resume, restart);
    this.root.append(el('h2', {}, 'PAUSED'), el('div', { class: 'rule' }), btns, this.slots.get('settings'), ...legends(), seed, this.slots.get('footer'));
  }

  slot(id: PauseSlot): HTMLElement { return this.slots.get(id); }

  setVisible(on: boolean): void { this.root.classList.toggle('hidden', !on); }

  update(): void { this.seedTxt.set(`SEED ${this.game.state.seed}`); }
}
