// Gauntlet (roadmap 3.5, PHASE3 §P3-D): the endless boon draft overlay. While the sim holds a draft (`s.draft`), the
// cards are up, the game runs at DRAFT_SLOWMO (no pause screen) and keys 1/2/3 pick — captured before the build
// hotkeys. When an endless run falls, its per-map Gauntlet row (best wave, best score) goes to the `bests` slice.
import * as cmd from '../../sim/commands';
import type { GameState } from '../../sim/types';
import { DraftOverlay } from '../../ui/draft';
import type { AppContext, Feature } from '../features';
import type { GameLoop } from '../loop';
import { defineBests, gauntletKey, isRankedConfig, recordGauntlet } from './bests';

/** Sim speed while the draft is open. */
export const DRAFT_SLOWMO = 0.2;

const KEYS: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 };

/** Index for a keydown (code first; `key` for keyboards that leave `code` empty). */
export function draftKeyIndex(code: string, key: string): number | null {
  if (code in KEYS) return KEYS[code]!;
  if (!code && (key === '1' || key === '2' || key === '3')) return Number(key) - 1;
  return null;
}

/**
 * Scale the loop's time by `factor()` without owning `timeScale`: main.ts writes the hit-stop slow-mo into it every
 * frame; this keeps that value as the base and multiplies the draft slow-mo on read.
 */
export function scaleLoopTime(loop: GameLoop, factor: () => number): void {
  let base = loop.timeScale;
  Object.defineProperty(loop, 'timeScale', {
    configurable: true,
    enumerable: true,
    get: () => base * factor(),
    set: (v: number) => { base = v; },
  });
}

function init(ctx: AppContext): void {
  const { game } = ctx;
  const overlay = new DraftOverlay(ctx.overlay);
  const live = (s: GameState) => !!s.draft && (s.phase === 'playing' || s.phase === 'countdown');
  scaleLoopTime(game.loop, () => (live(game.state) ? DRAFT_SLOWMO : 1));

  overlay.onPick = (id) => {
    const r = cmd.chooseBoon(game.state, id);
    ctx.audio.ui(r.ok ? 'upgrade' : 'deny');
  };

  const sync = () => {
    const s = game.state;
    if (live(s) && s.draft) {
      if (!overlay.open) ctx.audio.ui('click');
      const best = defineBests(ctx).get()[gauntletKey(s.config)];
      overlay.show({ options: s.draft.options, wave: s.draft.wave, stacks: s.mods.boons ?? {}, bestWave: best ? best.wave : null });
    } else if (overlay.open) overlay.hide();
  };
  ctx.onFrame(sync);

  window.addEventListener('keydown', (e) => {
    if (!overlay.open || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const i = draftKeyIndex(e.code, e.key);
    if (i === null) return;
    e.preventDefault();
    e.stopImmediatePropagation(); // capture phase: the build hotkeys never see it
    overlay.pick(i);
  }, { capture: true });

  // Gauntlet row: an endless run that fell (after the victory) is ranked like the run itself. Polled per frame (once
  // per state object) rather than from the gameOver event, so synchronous test advances are seen too.
  let recordedFor: GameState | null = null;
  ctx.onFrame(() => {
    const s = game.state;
    if (s === recordedFor || !s.endless || s.phase !== 'lost') return;
    recordedFor = s;
    if (!isRankedConfig(s.config) || ctx.params.autoplay) return;
    recordGauntlet(ctx, s, Date.now());
  });
}

export default { id: 'gauntlet', order: 120, init } satisfies Feature;
