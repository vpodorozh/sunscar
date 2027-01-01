// Share button on the over screen (roadmap 2.7, PHASE2 §D.3): slot `share`, after RETRY in tab order.
import { computeScore, type Grade } from '../../sim/score';
import { ShareCard } from '../../ui/shareCard';
import type { AppContext, Feature } from '../features';
import { portal } from '../portal';
import { dayOfIndex, weekOfIndex } from '../rotation';
import { encode } from '../runCode';
import { deliver, shareText, shareUrl, type ShareEnv } from '../share';
import { dailySlice } from '../slices/daily';

function shareEnv(): ShareEnv {
  const env: ShareEnv = {};
  if (typeof navigator.share === 'function') env.share = (d) => navigator.share(d);
  if (navigator.clipboard?.writeText) env.writeText = (t) => navigator.clipboard.writeText(t);
  return env;
}

function init(ctx: AppContext): void {
  if (!portal.capabilities.share) return; // portal builds hide share (P4-0)
  const { game } = ctx;
  /** Grade at the moment of victory stays for an endless continuation (as on the score card). */
  let wonGrade: Grade | null = null;
  /** The daily run that reaches run_end is the scored one only if its day had none before. */
  let practice = false;
  const slice = dailySlice(ctx.profile);

  const card = new ShareCard(() => {
    const s = game.state;
    const c = s.config;
    const r = computeScore(s);
    const length = c.length ?? 'siege';
    const difficulty = c.difficulty ?? 'veteran';
    const daily = c.daily ?? null;
    const text = shareText({
      daily, practice, length, difficulty, score: r.score, grade: wonGrade ?? r.grade, waveLog: s.stats.waveLog,
      streak: slice.get().streak,
    });
    // run code v1 cannot carry an operation's rule: head the text with the week and link the bare page
    const op = c.operation;
    const body = op === undefined ? text : [`SUNSCAR · OPERATION ${weekOfIndex(op)}`, ...text.split('\n').slice(1)].join('\n');
    const url = op === undefined ? shareUrl(location.href, encode({
      map: c.map ?? 'scar', length, difficulty, mutators: c.mutators ?? [], seed: s.seed, target: r.score,
    })) : location.origin + location.pathname;
    void deliver(shareEnv(), body, url).then((result) => {
      if (result === 'cancelled') return;
      if (result === 'manual') { card.showManual(`${body}\n${url}`); return; }
      if (result === 'clipboard') card.showCopied();
      ctx.bus.emit({ e: 'share', via: result });
    });
  });
  ctx.screens.over.slot('share').append(card.root);

  ctx.bus.on('run_start', () => {
    wonGrade = null;
    practice = false;
    card.reset();
  });
  // runs before daily records this attempt (order 101 < 106)
  ctx.bus.on('run_end', (e) => {
    const daily = e.state.config.daily;
    practice = daily !== undefined && slice.get().history[dayOfIndex(daily)]?.scored === true;
    if (e.won) wonGrade = computeScore(e.state).grade;
  });
}

export default { id: 'share', order: 101, init } satisfies Feature;
