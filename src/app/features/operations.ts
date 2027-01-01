// Weekly Operations (roadmap 4.5): the card under the Daily Strike, and on a won ranked operation its own medal,
// the Cores (once per week and difficulty, half for past weeks) and the Scorched Month badge.
import { td } from '../../ui/i18n';
import { mapName } from '../../ui/names';
import { MUTATORS } from '../../sim/data/mutators';
import { OP_RULES } from '../../sim/data/operations';
import { genSeedOf } from '../../sim/map';
import type { GameConfig } from '../../sim/types';
import { OperationsPanel } from '../../ui/operations';
import type { Medal } from '../bus';
import type { AppContext, Feature } from '../features';
import { monthWeeks, msToNextWeek, todayUTC, weekIndexOfDay, weekMonth, weekOfIndex, weeklyOperation } from '../rotation';
import { grantCores } from '../slices/arsenal';
import { improvedMedal } from '../slices/medals';
import { rotationSlice, type OpDifficulty, type RotationData } from '../slices/rotation';
import { isRankedConfig } from './bests';

export const OPERATION_CORES: Record<OpDifficulty, number> = { veteran: 40, scorched: 60 };

export interface OpReward { week: string; difficulty: OpDifficulty; medal: Medal | null; cores: number }

/**
 * What a finished run earns (null: not a winnable operation run). `medal` is null when the stored one is as good;
 * Cores are paid only for the first medal of that week and difficulty. `current` = this week's index.
 */
export function operationReward(
  c: Readonly<GameConfig>, won: boolean, leaks: number, data: Readonly<RotationData>, current: number,
): OpReward | null {
  const { operation, difficulty = 'veteran' } = c;
  if (!won || operation === undefined || c.rule === undefined || !isRankedConfig(c)) return null;
  if (difficulty === 'recruit' || !Number.isInteger(operation) || operation < 0 || operation > current) return null;
  const week = weekOfIndex(operation);
  const prev = data.medals[week]?.[difficulty];
  const cores = prev ? 0 : OPERATION_CORES[difficulty] / (operation < current ? 2 : 1);
  return { week, difficulty, medal: improvedMedal(prev, leaks === 0 ? 'flawless' : 'win'), cores };
}

/** Scorched Month: how many of the month's operations are cleared on Scorched. */
export function scorchedMonth(data: Readonly<RotationData>, month: string): { done: number; total: number; earned: boolean } {
  const weeks = monthWeeks(month);
  const done = weeks.filter((w) => data.medals[w]?.scorched).length;
  return { done, total: weeks.length, earned: weeks.length > 0 && done === weeks.length };
}

function init(ctx: AppContext): void {
  const { game, params } = ctx;
  const slice = rotationSlice(ctx.profile);
  const currentWeek = () => Math.max(0, weekIndexOfDay(todayUTC(Date.now())));
  /** Weeks back from the current one shown on the card. */
  let back = 0;
  let difficulty: OpDifficulty = 'veteran';
  let shownWeek = -1;

  const selected = () => Math.max(0, currentWeek() - back);
  const panel = new OperationsPanel({
    start: () => {
      ctx.audio.resume();
      game.setConfigLayer('challenge', { ...weeklyOperation(weekOfIndex(selected())), difficulty });
      game.newRun({ opening: undefined }); // cancels a pending first-run opening
    },
    step: (d) => {
      back = Math.min(currentWeek(), Math.max(0, back - d));
      render();
    },
    difficulty: () => {
      difficulty = difficulty === 'veteran' ? 'scorched' : 'veteran';
      render();
    },
  });
  ctx.screens.start.slot('daily').append(panel.root);

  function render(): void {
    shownWeek = currentWeek();
    const index = selected();
    const week = weekOfIndex(index);
    const op = weeklyOperation(week);
    const rule = OP_RULES[op.rule!];
    const data = slice.get();
    const month = weekMonth(week);
    panel.render({
      week, current: back === 0, first: index === 0, rule: td(`oprule.${op.rule!}.name`, rule.name), effect: td(`oprule.${op.rule!}.effect`, rule.effect),
      map: op.map === 'gen' ? mapName('gen', genSeedOf(op.mapSeed)) : mapName(op.map!, undefined, true), length: op.length!, difficulty,
      mutator: td(`mutator.${op.mutators![0]!}`, MUTATORS[op.mutators![0]!].name), medals: data.medals[week] ?? {},
      month, badge: scorchedMonth(data, month),
    });
  }
  render();
  slice.subscribe(render);

  let shownSecond = -1;
  ctx.onFrame(() => {
    if (game.state.phase !== 'menu') return;
    const now = Date.now();
    const second = Math.floor(now / 1000);
    panel.setActive(game.configLayer('challenge')?.operation !== undefined);
    if (second === shownSecond) return;
    shownSecond = second;
    if (currentWeek() !== shownWeek) render();
    panel.setCountdown(msToNextWeek(now));
  });

  ctx.bus.on('run_end', (e) => {
    if (params.autoplay) return;
    const r = operationReward(e.state.config, e.won, e.state.stats.leaks, slice.get(), currentWeek());
    if (!r?.medal) return;
    const medal = r.medal;
    slice.update((d) => { (d.medals[r.week] ??= {})[r.difficulty] = medal; });
    if (r.cores) grantCores(ctx.profile, ctx.bus, r.cores, 'operation');
  });
}

export default { id: 'operations', order: 107, init } satisfies Feature;
