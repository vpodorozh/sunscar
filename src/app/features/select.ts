// Select strip feature (PHASE2 §B.3): resolves the run options (URL > remembered > default), feeds the `'modes'`
// config layer, and mounts the strip into the start screen `modes` slot. A change in the strip is remembered in the
// `lastRun` slice and leaves any daily / challenge (clears the `'challenge'` layer). URL options are not remembered
// unless the player changes the strip.
import { t, td } from '../../ui/i18n';
import { mapName } from '../../ui/names';
import { LENGTHS } from '../../sim/data/modes';
import { MUTATORS } from '../../sim/data/mutators';
import { DIFFICULTY_IDS, LENGTH_IDS, MUTATOR_IDS } from '../../sim/ids';
import { GEN_SEEDS } from '../../sim/data/maps';
import { registeredMaps } from '../../sim/map';
import { SelectStrip } from '../../ui/select';
import type { AppContext, Feature } from '../features';
import { cleanMutators, resolveRunOptions, toConfigPatch } from '../runConfig';
import { lastRunSlice } from '../slices/lastRun';
import { medalCell, medalsSlice } from '../slices/medals';
import { isUnlocked } from '../unlocks';

function init(ctx: AppContext): void {
  const { game, profile } = ctx;
  const lastRun = lastRunSlice(profile);
  const medals = medalsSlice(profile);
  const allowed = (id: string) => isUnlocked(id, profile);

  let opts = resolveRunOptions(ctx.params, lastRun.get(), allowed);

  // P4-F Uncharted: every won run on 'gen' rolls the next validated map (a loss keeps the map for the retry);
  // `?mapseed=` pins one (links, tests). The app may use Math.random: the chosen seed travels in the config.
  const rollGen = () => GEN_SEEDS[Math.floor(Math.random() * GEN_SEEDS.length)]!;
  let genSeed = ctx.params.mapSeed ?? rollGen();

  /** Set the modes layer (a pending first-run opening survives: Game keeps one-shot patches across menu rebuilds). */
  const apply = (leaveChallenge = false) => {
    if (leaveChallenge) game.setConfigLayer('challenge', null); // picking a mode leaves a daily / challenge
    game.setConfigLayer('modes', { ...toConfigPatch(opts), mapSeed: opts.map === 'gen' ? genSeed : undefined });
  };
  apply();

  const strip = new SelectStrip({
    maps: [...registeredMaps().map((id) => ({ id, name: mapName(id, undefined, true) })), { id: 'gen' as const, name: mapName('gen', undefined, true) }],
    lengths: LENGTH_IDS.map((id) => ({ id, name: t(`length.${id}`), sub: String(LENGTHS[id].finalWave) })),
    difficulties: DIFFICULTY_IDS.map((id) => ({ id, name: t(`difficulty.${id}`) })),
    mutators: MUTATOR_IDS.map((id) => ({ id, name: td(`mutator.${id}`, MUTATORS[id].name), glyph: MUTATORS[id].glyph, scoreMult: MUTATORS[id].scoreMult })),
    value: opts,
    isAvailable: (id) => allowed(id),
    isMapAvailable: (id) => allowed(id), // P3-0: Arsenal-locked maps are hidden until bought
    medal: (map, length, difficulty) => medals.get().cells[medalCell(map, length, difficulty)] ?? null,
    onChange: (v) => {
      if (v.map === 'gen' && opts.map !== 'gen') genSeed = rollGen(); // choosing Uncharted again charts a new map
      opts = { ...v, mutators: cleanMutators(v.mutators, allowed) };
      lastRun.update((d) => { Object.assign(d, opts, { mutators: [...opts.mutators] }); });
      apply(true);
    },
    onStart: () => ctx.screens.start.root.querySelector<HTMLButtonElement>('[data-testid="start-button"]')?.click(),
  });
  ctx.screens.start.slot('modes').append(strip.root);

  medals.subscribe(() => strip.refresh());
  ctx.bus.on('unlock', () => strip.refresh()); // P2-C unlocks reveal more mutator toggles
  ctx.bus.on('run_start', () => { if (strip.isOpen()) strip.setOpen(false, false); });
  ctx.bus.on('run_end', (e) => {
    if (!e.won || e.state.config.map !== 'gen' || game.configLayer('modes')?.map !== 'gen') return;
    genSeed = rollGen();
    apply();
  });
  // start-screen kicker follows the run START plays (mode strip, daily or challenge layer)
  ctx.onFrame(() => { if (game.state.phase === 'menu') ctx.screens.start.setWaves(game.state.mods.finalWave); });
}

export default { id: 'select', order: 150, init } satisfies Feature;
