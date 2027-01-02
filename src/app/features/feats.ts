// Feats (roadmap 2.4, PHASE2 §C.3): per-run accumulators from the sim event stream (reset on run_start), evaluated on
// run_end (and again when an endless run after a victory finally falls). Each unlock → `feats` slice +
// { e: 'feat_unlocked', id } + Cores by tier + a toast (queued, one visible). Debug runs (?god, ?wave, ?money) and
// autoplay never unlock feats.
import { t, td } from '../../ui/i18n';
import { hasWon } from '../../sim/score';
import type { GameState } from '../../sim/types';
import { Toasts, type ToastSpec } from '../../ui/toasts';
import { campaignProgress } from '../campaign';
import { addRunProgress, evaluateFeats, FEAT_BY_ID, featCores, FeatTracker, withCampaignProgress } from '../feats';
import type { AppContext, Feature } from '../features';
import { grantCores } from '../slices/arsenal';
import { campaignSlice } from '../slices/campaign';
import { dailySlice } from '../slices/daily';
import { featsSlice } from '../slices/feats';
import { medalsSlice } from '../slices/medals';
import { isRankedConfig } from './bests';

interface CounterView { runs?: number; wins?: number; daysPlayed?: number }

function init(ctx: AppContext): void {
  const { bus, profile, params } = ctx;
  const slice = featsSlice(profile);
  const tracker = new FeatTracker();
  const toasts = new Toasts(ctx.overlay);
  toasts.onShow = () => ctx.audio.ui('upgrade');
  // feats earned on the result screen show as one block once a run is on screen again
  toasts.summarize = (list) => {
    const [top, ...rest] = [...list].sort((a, b) => (b.tier ?? 1) - (a.tier ?? 1)) as [ToastSpec, ...ToastSpec[]];
    const reward = list.reduce((n, x) => n + Number(x.reward ?? 0), 0);
    return { ...top, detail: rest.map((x) => x.title).join(' · '), reward: `+${reward}` };
  };
  let ranked = false;

  bus.on('run_start', (e) => {
    tracker.reset();
    ranked = isRankedConfig(e.config) && !params.autoplay;
  });
  ctx.onSimEvents((events) => { if (!ctx.game.replaying) tracker.feed(events); }); // P4-C: not during playback

  const settle = (won: boolean, s: Readonly<GameState>) => {
    if (!ranked) return;
    const cur = slice.get();
    // CAMPAIGN: features/campaign.ts (order 108) and medals (per-event run_end) have already stored this run's result
    const camp = campaignProgress(campaignSlice(profile).get(), medalsSlice(profile).get().cells);
    const progress = withCampaignProgress(addRunProgress(cur.progress, s, tracker.tally, tracker.killsCredited), camp);
    tracker.killsCredited = s.stats.kills;
    // counters (telemetry, read only): this '*' listener runs after the telemetry sink counted the run_end
    const c = (profile.snapshot().slices.counters?.d ?? {}) as CounterView;
    const fresh = evaluateFeats({
      won, s, tally: tracker.tally,
      counters: { runs: c.runs ?? 0, wins: c.wins ?? 0, daysPlayed: c.daysPlayed ?? 0 },
      progress, streak: dailySlice(profile).get().streak, unlocked: cur.unlocked,
    });
    const runNo = c.runs ?? 0;
    slice.update((d) => {
      d.progress = progress;
      for (const id of fresh) d.unlocked[id] = runNo;
    });
    for (const id of fresh) {
      const f = FEAT_BY_ID[id]!;
      const cores = featCores(id);
      bus.emit({ e: 'feat_unlocked', id });
      grantCores(profile, bus, cores, 'feat');
      toasts.push({ kicker: t('feats.kicker'), title: td(`feat.${id}.name`, f.name), detail: td(`feat.${id}.desc`, f.desc), reward: `+${cores}`, tier: f.tier });
    }
  };

  // '*' so this runs after the per-event run_end handlers (telemetry counts wins on '*' too, registered earlier)
  bus.on('*', (e) => { if (e.e === 'run_end') settle(e.won, e.state); });
  ctx.onSimEvents((events, s) => {
    if (ctx.game.replaying) return;
    if (s.phase === 'lost' && hasWon(s) && events.some((ev) => ev.t === 'gameOver' && !ev.won)) settle(true, s);
  });
}

export default { id: 'feats', order: 110, init } satisfies Feature;
