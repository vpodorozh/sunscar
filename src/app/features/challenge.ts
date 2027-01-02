// `?c=<run code>` (roadmap 2.7, PHASE2 §D.2): the link's run goes into the 'challenge' config layer, so START (one
// click) and every RETRY play the sharer's seed and options. Perks are off. An invalid code is ignored.
// RELEASE_REVIEW_1 B2: the same path takes a code pasted into RIVALS at runtime (importChallenge), which is how the
// desktop build, which cannot open links, plays a friend's challenge.
import { ChallengeChip } from '../../ui/daily';
import type { AppContext, Feature } from '../features';
import { decode, type RunSpec } from '../runCode';

const importers = new WeakMap<object, (code: string) => boolean>();

/**
 * Apply a pasted run code as the challenge (start screen only). False when the code does not decode, the start screen
 * is not up, or the feature is not installed.
 */
export function importChallenge(ctx: Pick<AppContext, 'game'>, code: string): boolean {
  return importers.get(ctx.game)?.(code) ?? false;
}

function init(ctx: AppContext): void {
  let spec: RunSpec | null = null;
  let chip: ChallengeChip | null = null;

  const apply = (next: RunSpec) => {
    spec = next;
    const { target, ...run } = next;
    ctx.game.setConfigLayer('challenge', { ...run, perks: [] });
    const fresh = new ChallengeChip({ ...run, target });
    if (chip) chip.root.replaceWith(fresh.root);
    else ctx.screens.start.slot('daily').append(fresh.root);
    chip = fresh;
  };

  importers.set(ctx.game, (code) => {
    const next = decode(code);
    if (!next || ctx.game.state.phase !== 'menu' || ctx.game.replaying) return false;
    apply(next);
    return true;
  });

  const boot = ctx.params.code ? decode(ctx.params.code) : null;
  if (boot) apply(boot);
  // picking a mode or the daily replaces the layer: the chip goes with it
  ctx.onFrame(() => {
    if (!chip || !spec || ctx.game.state.phase !== 'menu') return;
    const layer = ctx.game.configLayer('challenge');
    chip.setVisible(layer !== null && layer.daily === undefined && layer.operation === undefined && layer.seed === spec.seed);
  });
}

export default { id: 'challenge', order: 105, init } satisfies Feature;
