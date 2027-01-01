// Daily Strike (roadmap 2.6, PHASE2 §D.2–D.3): the start-screen entry, and on a finished daily run the record, the
// streak and the Cores bonus. The day of a run comes from its config (a resumed daily counts for its own day).
import { computeScore } from '../../sim/score';
import { DailyPanel } from '../../ui/daily';
import type { AppContext, Feature } from '../features';
import { dailyConfig, dayOfIndex, msToNextDay, todayUTC } from '../rotation';
import { encode } from '../runCode';
import { dailySlice } from '../slices/daily';
import { grantCores } from '../slices/arsenal';
import { currentStreak, recordDaily } from '../streak';

export const DAILY_CORES = (streak: number): number => 20 + 2 * Math.min(streak, 7);

function init(ctx: AppContext): void {
  const { game, params } = ctx;
  const slice = dailySlice(ctx.profile);
  const today = () => params.daily ?? todayUTC(Date.now());

  const panel = new DailyPanel(() => {
    ctx.audio.resume();
    game.setConfigLayer('challenge', { ...dailyConfig(today()) });
    game.newRun({ opening: undefined }); // cancels a pending first-run opening
  });
  ctx.screens.start.slot('daily').append(panel.root);

  let shownDay = '';
  let shownSecond = -1;
  const render = () => {
    const day = today();
    shownDay = day;
    const d = slice.get();
    panel.render({ day, mutators: dailyConfig(day).mutators ?? [], streak: currentStreak(d, day), history: d.history });
  };
  render();
  slice.subscribe(render);

  ctx.onFrame(() => {
    if (game.state.phase !== 'menu') return;
    const now = Date.now();
    const second = Math.floor(now / 1000);
    panel.setActive(game.configLayer('challenge')?.daily !== undefined);
    if (second === shownSecond) return;
    shownSecond = second;
    if (today() !== shownDay) render();
    panel.setCountdown(msToNextDay(now));
  });

  ctx.bus.on('run_end', (e) => {
    const s = e.state;
    const c = s.config;
    if (c.daily === undefined || c.god || c.startWave !== undefined || c.startMoney !== undefined || params.autoplay) return;
    const day = dayOfIndex(c.daily);
    const r = computeScore(s);
    const code = encode({
      map: c.map ?? 'scar', length: c.length ?? 'siege', difficulty: c.difficulty ?? 'veteran',
      mutators: c.mutators ?? [], seed: s.seed, target: r.score,
    });
    let scored = false;
    slice.update((d) => { scored = recordDaily(d, day, { score: r.score, grade: r.grade, code }); });
    if (!scored) return;
    grantCores(ctx.profile, ctx.bus, DAILY_CORES(slice.get().streak), 'daily');
    ctx.bus.emit({ e: 'daily_complete', day, score: r.score });
  });
}

export default { id: 'daily', order: 106, init } satisfies Feature;
