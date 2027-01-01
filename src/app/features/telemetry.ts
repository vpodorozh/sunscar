// Wires the telemetry sinks to the app bus, counts play time, and mounts the `?stats` overlay (PHASE1 P1-D).
import { createStatsOverlay } from '../../ui/statsOverlay';
import type { Feature } from '../features';
import { connectTelemetry, createCounterSink } from '../telemetry';

/** How often accumulated play time is written to the profile. */
const COMMIT_S = 5;

export default {
  id: 'telemetry',
  order: 10, // subscribe before other features can emit
  init({ bus, profile, game, params, onFrame }) {
    const sink = createCounterSink(profile, Date.now);
    connectTelemetry(bus, sink);
    const overlay = params.stats ? createStatsOverlay(document.body, sink.counters, bus.recent) : null;
    if (overlay) bus.on('*', overlay.render);

    let pending = 0;
    const commit = () => {
      if (pending <= 0) return;
      sink.addPlayTime(pending);
      pending = 0;
      overlay?.render();
    };
    onFrame((realDt) => {
      const phase = game.state.phase;
      if ((phase === 'playing' || phase === 'countdown') && !game.loop.paused && !game.replaying) { // P4-C: playback is not play time
        pending += realDt;
        if (pending >= COMMIT_S) commit();
      } else commit();
    });
    // the profile's own pagehide flush runs before these listeners, so flush again after committing
    const save = () => { commit(); profile.flush(); };
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  },
} satisfies Feature;
