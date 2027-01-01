// `?c=<run code>` (roadmap 2.7, PHASE2 §D.2): the link's run goes into the 'challenge' config layer, so START (one
// click) and every RETRY play the sharer's seed and options. Perks are off. An invalid code is ignored.
import { ChallengeChip } from '../../ui/daily';
import type { AppContext, Feature } from '../features';
import { decode } from '../runCode';

function init(ctx: AppContext): void {
  const spec = ctx.params.code ? decode(ctx.params.code) : null;
  if (!spec) return;
  const { target, ...run } = spec;
  ctx.game.setConfigLayer('challenge', { ...run, perks: [] });
  const chip = new ChallengeChip({ ...run, target });
  ctx.screens.start.slot('daily').append(chip.root);
  // picking a mode or the daily replaces the layer: the chip goes with it
  ctx.onFrame(() => {
    if (ctx.game.state.phase !== 'menu') return;
    const layer = ctx.game.configLayer('challenge');
    chip.setVisible(layer !== null && layer.daily === undefined && layer.seed === spec.seed);
  });
}

export default { id: 'challenge', order: 105, init } satisfies Feature;
