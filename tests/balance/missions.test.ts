// Campaign mission bands (docs/tech/CAMPAIGN.md §7.1), part of `npm run balance`. The greedy bot with the mission's
// botPlan on the shipped seed and the next nine: wins, 3-star runs and each goal alone inside the tier's band; the
// shipped seed is won; every goal is met at least once; from m05 on the build-only bot loses the shipped seed; and the
// pinned table of stars on the shipped seed (determinism regression). Band numbers live in bands.ts.
// MISSIONS=m01,m05 limits the run; BALANCE_ENFORCE=0 only prints the table.
import { afterAll, describe, expect, it } from 'vitest';
import { MISSIONS } from '../../src/sim/data/missions';
import { MISSION_IDS, type MissionId } from '../../src/sim/ids';
import { goalViews, missionConfig, missionStars } from '../../src/sim/mission';
import type { GameState } from '../../src/sim/types';
import { runBot } from '../unit/helpers';
import { MISSION_BANDS, MISSION_BUILD_ONLY_FROM, MISSION_SEED_COUNT } from './bands';

const only = process.env.MISSIONS ? process.env.MISSIONS.split(',') : null;
const enforce = process.env.BALANCE_ENFORCE !== '0';

/** Stars the greedy bot earns on each mission's shipped seed (update deliberately, with the reason in the commit). */
export const PINNED_STARS: Record<MissionId, 0 | 1 | 2 | 3> = {
  m01: 3, m02: 3, m03: 2, m04: 2, m05: 2, s01: 2, m06: 3, m07: 1, m08: 2, m09: 2,
};

const lines: string[] = [];

function run(id: MissionId, k: number, opts?: Parameters<typeof runBot>[2]): GameState {
  return runBot({ ...missionConfig(id), seed: MISSIONS[id].seed + k }, 3600, opts);
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(0));

describe('campaign missions (§7.1)', () => {
  for (const id of MISSION_IDS) {
    if (only && !only.includes(id)) continue;
    it(id, () => {
      const band = MISSION_BANDS[id];
      const runs = Array.from({ length: MISSION_SEED_COUNT }, (_, k) => run(id, k));
      const wins = runs.filter((s) => s.phase === 'won').length;
      const stars = runs.map(missionStars);
      const views = runs.map((s) => goalViews(s));
      const metA = views.filter((v) => v[0].state === 'met').length;
      const metB = views.filter((v) => v[1].state === 'met').length;
      const three = stars.filter((n) => n === 3).length;
      const order = MISSION_IDS.indexOf(id);
      const buildOnly = order >= MISSION_IDS.indexOf(MISSION_BUILD_ONLY_FROM) ? run(id, 0, { upgrades: false }) : null;
      const [ga, gb] = MISSIONS[id].goals;
      const val = (i: 0 | 1) => views.map((v) => (v[i].k === 'time' || v[i].k === 'boss') && runs[views.indexOf(v)]!.phase !== 'won' ? '·' : fmt(v[i].value)).join(' ');
      lines.push(`| ${id} | ${wins}/10 | ${three} | ${ga.k} ${'max' in ga ? '≤' : '≥'} ${'max' in ga ? ga.max : ga.min}: ${metA} (${val(0)}) | ${gb.k} ${'max' in gb ? '≤' : '≥'} ${'max' in gb ? gb.max : gb.min}: ${metB} (${val(1)}) | ${stars.join('')} | ${buildOnly ? buildOnly.phase : '—'} |`);
      if (!enforce) return;
      expect(runs[0]!.phase, `${id}: shipped seed won`).toBe('won');
      expect(wins, `${id}: wins`).toBeGreaterThanOrEqual(band.minWins);
      if (band.min3 !== null) expect(three, `${id}: 3-star runs`).toBeGreaterThanOrEqual(band.min3);
      if (band.max3 !== null) expect(three, `${id}: 3-star runs`).toBeLessThanOrEqual(band.max3);
      for (const [n, g] of [[metA, 'A'], [metB, 'B']] as const) {
        expect(n, `${id}: goal ${g}`).toBeGreaterThanOrEqual(Math.max(1, band.goal[0]));
        expect(n, `${id}: goal ${g}`).toBeLessThanOrEqual(band.goal[1]);
      }
      if (buildOnly) expect(buildOnly.phase, `${id}: build-only bot`).toBe('lost');
      expect(stars[0], `${id}: pinned stars on the shipped seed`).toBe(PINNED_STARS[id]);
    });
  }

  afterAll(() => {
    process.stdout.write(`\n| Mission | Wins | 3★ | Goal A: met (values) | Goal B: met (values) | Stars per seed | Build-only |\n|---|---|---|---|---|---|---|\n${lines.join('\n')}\n`);
  });
});
