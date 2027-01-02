// MENU from the pause screen (RELEASE_REVIEW_1 B1). The result screen's MENU goes straight to game.toMenu() (the run
// is over and paid). From pause the rule is:
//   - an unfinished run that the autosave can hold (phase 'playing', saving enabled) is saved as it stands, so the
//     start screen offers CONTINUE · WAVE N; no question asked, nothing is lost;
//   - a run that cannot be saved (saving off: ?test, ?autoplay) asks once: LEAVE RUN / KEEP PLAYING (focus on KEEP);
//   - the countdown before the first wave and a replay leave at once (nothing to lose).
// The confirm row sits under the pause buttons, inside the pause focus scope, so mouse, touch, keyboard and pad reach
// it without a new layer. Closing the pause screen (RESUME, P, B) drops it.
import { t } from '../../ui/i18n';
import { el } from '../../ui/dom';
import type { AppContext, Feature } from '../features';
import { canSave, defineRun, makeSave, savingEnabled } from './resume';
import '../../ui/css/menu.css';

export type LeaveAction = 'leave' | 'save' | 'confirm';

/** What MENU on the pause screen does for this run (pure, unit-tested). */
export function leaveAction(o: { replaying: boolean; phase: string; saveable: boolean; savingOn: boolean }): LeaveAction {
  if (o.replaying || o.phase !== 'playing') return 'leave';
  return o.saveable && o.savingOn ? 'save' : 'confirm';
}

function init(ctx: AppContext): void {
  const { game, screens } = ctx;
  const run = defineRun(ctx);
  const savingOn = savingEnabled(ctx.params, typeof location === 'undefined' ? '' : location.search);
  const pause = screens.pause;

  const box = el('div', { class: 'menu-confirm hidden', role: 'group', 'aria-label': t('menu.button'), 'data-testid': 'menu-confirm' });
  const msg = el('p', { class: 'micro menu-confirm-msg', id: 'menu-confirm-msg' }, t('menu.confirm'));
  const leave = el('button', { class: 'ghost menu-confirm-leave', 'data-testid': 'menu-confirm-leave', 'aria-describedby': msg.id }, t('menu.leave'));
  const stay = el('button', { class: 'ghost', 'data-testid': 'menu-confirm-stay' }, t('menu.stay'));
  const row = el('div', { class: 'menu-confirm-row' });
  row.append(stay, leave);
  box.append(msg, row);
  pause.menuBtn.parentElement?.after(box);
  let asking = false;
  const ask = () => {
    asking = true;
    box.classList.remove('hidden');
    pause.menuBtn.classList.add('hidden');
    stay.focus({ preventScroll: true });
  };

  const close = (refocus: boolean) => {
    if (!asking) return;
    asking = false;
    box.classList.add('hidden');
    pause.menuBtn.classList.remove('hidden');
    if (refocus) pause.menuBtn.focus({ preventScroll: true });
  };
  const go = () => { close(false); game.toMenu(); };

  pause.onMenu = () => {
    const s = game.state;
    const action = leaveAction({ replaying: game.replaying, phase: s.phase, saveable: canSave(s), savingOn });
    if (action === 'save') {
      try { run.replace(makeSave(s, Date.now())); } catch (err) {
        ctx.errors.push(`menu: save failed: ${err instanceof Error ? err.message : String(err)}`);
        ask(); // could not save: ask instead of losing the run silently
        return;
      }
      ctx.profile.flush();
      go();
      return;
    }
    if (action === 'leave') { go(); return; }
    ask();
  };
  stay.addEventListener('click', () => close(true));
  leave.addEventListener('click', go);

  ctx.onFrame(() => { if (asking && pause.root.classList.contains('hidden')) close(false); });
}

export default { id: 'menu', order: 111, init } satisfies Feature;
