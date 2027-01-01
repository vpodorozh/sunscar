// Daily Strike (roadmap 2.6, PHASE2 §D.2–D.3): the start-screen entry, and on a finished daily run the record, the
// streak and the Cores bonus. The day of a run comes from its config (a resumed daily counts for its own day).
import { computeScore } from '../../sim/score';
import { DailyPanel } from '../../ui/daily';
import type { AppContext, Feature } from '../features';
import { dailyConfig, dayIndex, dayOfIndex, msToNextDay, todayUTC } from '../rotation';
import { encode } from '../runCode';
import { dailySlice } from '../slices/daily';
import { grantCores } from '../slices/arsenal';
import { currentStreak, dropFuture, recordDaily } from '../streak';
import type { Params } from '../params';

export const DAILY_CORES = (streak: number): number => 20 + 2 * Math.min(streak, 7);

/** `?test` / `?debug` may force any day (e2e, QA); otherwise `?daily=` only counts when it names today. */
const trusted = (p: Pick<Params, 'test' | 'debug'>): boolean => p.test || p.debug;

/**
 * Integrity rule for a finished daily run of `day` (PHASE2 §D.2 hardening): may it be scored and paid? A day after
 * the real UTC today never scores; a `?daily=` link scores only for today. Trusted (test/debug) sessions skip both.
 */
export function dailyScorable(day: string, realToday: string, p: Pick<Params, 'test' | 'debug' | 'daily'>): boolean {
  if (trusted(p)) return true;
  if (dayIndex(day) > dayIndex(realToday)) return false;
  return p.daily === null || p.daily === realToday;
}

function init(ctx: AppContext): void {
  const { game, params } = ctx;
  const slice = dailySlice(ctx.profile);
  const realToday = () => todayUTC(Date.now());
  /** Day shown and played from the panel. A foreign `?daily=` day is playable, but only as practice. */
  const today = () => params.daily ?? realToday();
  /** Latest day the profile may hold records for. */
  const horizon = () => (trusted(params) && params.daily !== null && dayIndex(params.daily) > dayIndex(realToday()) ? params.daily : realToday());
  if (dropFuture({ ...slice.get(), history: { ...slice.get().history } }, horizon())) slice.update((d) => { dropFuture(d, horizon()); });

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
    if (!dailyScorable(day, realToday(), params)) return;
    const r = computeScore(s);
    const code = encode({
      map: c.map ?? 'scar', length: c.length ?? 'siege', difficulty: c.difficulty ?? 'veteran',
      mutators: c.mutators ?? [], seed: s.seed, target: r.score,
    });
    let scored = false;
    slice.update((d) => {
      dropFuture(d, horizon());
      scored = recordDaily(d, day, { score: r.score, grade: r.grade, code });
    });
    if (!scored) return;
    grantCores(ctx.profile, ctx.bus, DAILY_CORES(slice.get().streak), 'daily');
    ctx.bus.emit({ e: 'daily_complete', day, score: r.score });
  });
}

export default { id: 'daily', order: 106, init } satisfies Feature;
