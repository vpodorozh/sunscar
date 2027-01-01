// Start, pause and victory/defeat screens (split from the former menus.ts). Features mount into named slots:
//   ctx.screens.start.slot('resume').append(button)
// Slot ids are fixed for the whole roadmap (OVERVIEW C-2); empty slots collapse (css/screens.css).
import type { Game } from '../../app/game';
import '../css/screens.css';
import { colossusFinaleHold } from '../../render/models/enemies/colossus';
import { OverScreen } from './over';
import { PauseScreen } from './pause';
import { StartScreen } from './start';

export type { ScreenHandle } from './slots';
export { START_SLOTS, type StartSlot } from './start';
export { PAUSE_SLOTS, type PauseSlot } from './pause';
export { OVER_SLOTS, type OverSlot } from './over';

export class Screens {
  readonly start: StartScreen;
  readonly pause: PauseScreen;
  readonly over: OverScreen;
  private lastPhase = '';
  private lastPaused: boolean | null = null;

  constructor(overlay: HTMLElement, private readonly game: Game, onStart: () => void) {
    this.start = new StartScreen(onStart);
    this.pause = new PauseScreen(game);
    this.over = new OverScreen(game);
    overlay.append(this.start.root, this.pause.root, this.over.root);
  }

  update(): void {
    const s = this.game.state;
    const paused = this.game.loop.paused;
    // a Sand Colossus finale: let its collapse play out before the victory screen covers it (P3-E)
    const hold = s.phase === 'won' && colossusFinaleHold();
    if (s.phase !== this.lastPhase && !hold) {
      this.lastPhase = s.phase;
      this.start.setVisible(s.phase === 'menu');
      this.over.setVisible(s.phase === 'won' || s.phase === 'lost');
    }
    if (paused !== this.lastPaused) {
      this.lastPaused = paused;
      this.pause.setVisible(paused);
    }
    if (paused) this.pause.update();
  }
}
