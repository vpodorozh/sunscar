// Start, pause, victory and defeat screens.
import type { Game } from '../app/game';
import { FINAL_WAVE } from '../sim/constants';
import { el, Text } from './dom';

const CONTROLS: [string, string][] = [
  ['LMB', 'pad / fire'], ['1–6', 'build'], ['U', 'upgrade'], ['X', 'sell'], ['T', 'target'],
  ['Q', 'orbital'], ['E', 'overcharge'], ['SPACE', 'next wave'], ['WASD', 'pan'], ['RMB', 'rotate'], ['F', 'speed'], ['P', 'pause'],
];

function controlRow(): string {
  return CONTROLS.map(([k, v]) => `<span><kbd>${k}</kbd>${v}</span>`).join('');
}

function legends(): HTMLElement[] {
  return [
    el('div', { class: 'glyphs keys' }, controlRow()),
    el('div', { class: 'glyphs touch' }, '<span>Tap a pad to build</span><span>Hold ground to fire</span><span>Drag · pinch · twist camera</span>'),
  ];
}

/** Portrait-only nudge on the start screen; dismissal is remembered. */
function rotateHint(): HTMLElement {
  const KEY = 'sunscar.rotate-hint';
  const chip = el('button', { class: 'rotate-hint', 'data-testid': 'rotate-hint' }, 'ROTATE FOR A WIDER VIEW <b aria-label="Dismiss">✕</b>');
  let seen = false;
  try { seen = localStorage.getItem(KEY) === '1'; } catch { /* storage blocked */ }
  if (seen) chip.classList.add('hidden');
  chip.addEventListener('click', () => {
    chip.classList.add('hidden');
    try { localStorage.setItem(KEY, '1'); } catch { /* storage blocked */ }
  });
  return chip;
}

export class Menus {
  private start: HTMLElement;
  private pause: HTMLElement;
  private over: HTMLElement;
  private overTitle: Text;
  private overKicker: Text;
  private overStats: HTMLElement;
  private continueBtn: HTMLButtonElement;
  private seedTxt: Text;
  private lastPhase = '';
  private lastPaused: boolean | null = null;

  constructor(overlay: HTMLElement, private readonly game: Game, onStart: () => void) {
    this.start = el('div', { class: 'screen start' });
    const startBtn = el('button', { class: 'big', 'data-testid': 'start-button' }, 'START <kbd>SPACE</kbd>');
    startBtn.addEventListener('click', () => onStart());
    this.start.append(
      el('div', { class: 'kicker micro' }, 'FORTRESS DEFENSE · 20 WAVES'),
      el('h1', {}, 'SUNSCAR'),
      el('div', { class: 'rule' }),
      startBtn,
      ...legends(),
      rotateHint(),
    );

    this.pause = el('div', { class: 'screen pause hidden' });
    const resume = el('button', { class: 'big', 'data-testid': 'resume-button' }, 'RESUME <kbd>P</kbd>');
    resume.addEventListener('click', () => this.game.pause(false));
    const restart = el('button', { class: 'ghost', 'data-testid': 'restart-button' }, 'RESTART');
    restart.addEventListener('click', () => this.game.restart());
    const seed = el('div', { class: 'micro seed num' });
    this.seedTxt = new Text(seed);
    const btns = el('div', { class: 'btns' });
    btns.append(resume, restart);
    this.pause.append(el('h2', {}, 'PAUSED'), el('div', { class: 'rule' }), btns, ...legends(), seed);

    this.over = el('div', { class: 'screen over hidden', 'data-testid': 'gameover' });
    const kicker = el('div', { class: 'kicker micro' });
    const title = el('h2');
    this.overKicker = new Text(kicker);
    this.overTitle = new Text(title);
    this.overStats = el('dl', { class: 'statgrid num' });
    const retry = el('button', { class: 'big', 'data-testid': 'retry-button' }, 'RETRY');
    retry.addEventListener('click', () => this.game.restart());
    this.continueBtn = el('button', { class: 'big alt hidden', 'data-testid': 'continue-button' }, 'CONTINUE · ENDLESS');
    this.continueBtn.addEventListener('click', () => this.game.continueEndless());
    const row = el('div', { class: 'btns' });
    row.append(this.continueBtn, retry);
    this.over.append(kicker, title, el('div', { class: 'rule' }), this.overStats, row);

    overlay.append(this.start, this.pause, this.over);
  }

  update(): void {
    const s = this.game.state;
    const paused = this.game.loop.paused;
    if (s.phase !== this.lastPhase) {
      this.lastPhase = s.phase;
      this.start.classList.toggle('hidden', s.phase !== 'menu');
      const over = s.phase === 'won' || s.phase === 'lost';
      this.over.classList.toggle('hidden', !over);
      this.over.classList.toggle('won', s.phase === 'won');
      if (over) {
        const won = s.phase === 'won';
        this.overKicker.set(won ? `WAVE ${s.wave} CLEARED` : `FELL ON WAVE ${s.wave}${s.endless ? '' : ` / ${FINAL_WAVE}`}`);
        this.overTitle.set(won ? 'VICTORY' : 'FORTRESS FALLEN');
        this.continueBtn.classList.toggle('hidden', !won);
        const st = s.stats;
        const cell = (k: string, v: string | number) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
        this.overStats.innerHTML = cell('WAVE', s.wave) + cell('KILLS', st.kills) + cell('BEST COMBO', `×${s.combo.best}`)
          + cell('SOLITE EARNED', st.earned) + cell('DAMAGE', Math.round(st.damageDealt).toLocaleString('en-US')) + cell('LEAKS', st.leaks);
      }
    }
    if (paused !== this.lastPaused) {
      this.lastPaused = paused;
      this.pause.classList.toggle('hidden', !paused);
    }
    if (paused) this.seedTxt.set(`SEED ${s.seed}`);
  }
}
