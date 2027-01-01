// Medals (roadmap 2.2, PHASE2 §B.3): a won, clean run (no mutators, god, debug start, daily) earns its
// map × length × difficulty cell a medal — 'flawless' with no leaks, else 'win'. Upgrade only. Emits
// `medal_awarded` only when the cell improved (P2-C pays Cores on it) and stamps the over screen `rewards` slot.
import { t } from '../../ui/i18n';
import { mapName } from '../../ui/names';
import { genSeedOf } from '../../sim/map';
import { MedalStamp } from '../../ui/medals';
import type { AppContext, Feature } from '../features';
import { improvedMedal, medalsSlice, runMedal } from '../slices/medals';

function init(ctx: AppContext): void {
  const medals = medalsSlice(ctx.profile);
  const stamp = new MedalStamp();
  const slot = ctx.screens.over.slot('rewards');
  const reduced = () => (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) || ctx.settings.get().flash === 'reduced';

  ctx.bus.on('run_start', () => stamp.root.remove());

  ctx.bus.on('run_end', (e) => {
    if (ctx.params.autoplay) return;
    const c = e.state.config;
    const r = runMedal(c, e.won, e.state.stats.leaks);
    if (!r) return;
    const prev = medals.get().cells[r.cell];
    const next = improvedMedal(prev, r.medal);
    if (!next) return;
    medals.update((d) => { d.cells[r.cell] = next; });
    ctx.bus.emit({ e: 'medal_awarded', cell: r.cell, medal: next });
    const label = `${mapName(c.map ?? 'scar', c.map === 'gen' ? genSeedOf(c.mapSeed) : undefined)} · ${t(`length.${c.length ?? 'siege'}`)} · ${t(`difficulty.${c.difficulty ?? 'veteran'}`)}`;
    stamp.show(next, label, prev !== undefined, !reduced());
    slot.prepend(stamp.root);
  });
}

export default { id: 'medals', order: 120, init } satisfies Feature;
