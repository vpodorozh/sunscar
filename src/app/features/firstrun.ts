// First-run start screen (review S6): until the first run is over a new player sees START, SETTINGS (and QUIT) only;
// map, length, difficulty, mutators, Daily Strike, Operation, Arsenal and Rivals sit behind one compact toggle.
// Scripted and shared-run sessions (the coach's rule, `?coach=1` forces) always get the full screen.
import { el } from '../../ui/dom';
import { t } from '../../ui/i18n';
import type { AppContext, Feature } from '../features';
import { flags } from '../profile';
import { coachMode } from './coach';

function init(ctx: AppContext): void {
  if (!coachMode(ctx.params, location.search).opening) return;
  const root = ctx.screens.start.root;
  const more = el('button', { type: 'button', class: 'ghost start-more', 'data-testid': 'start-more' }, t('start.more'));
  ctx.screens.start.slot('meta').before(more);
  let open = false;
  const sync = () => {
    const first = !flags.get().firstRunDone;
    root.classList.toggle('first-run', first && !open);
    more.classList.toggle('hidden', !first || open); // opened: it has done its job, and the height is needed
  };
  more.addEventListener('click', () => {
    open = true;
    sync();
    root.querySelector<HTMLElement>('.sel-seg button[aria-checked="true"]')?.focus();
  });
  flags.subscribe(sync);
  sync();
}

// after coach (marks returning players done) and every start-screen feature
export default { id: 'firstrun', order: 155, init } satisfies Feature;
