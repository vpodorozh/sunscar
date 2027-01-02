// MAPS2 mechanic HUD wiring (§1.4): mounts the flood chip / gate button for the current run's map (rebuilt when the
// map changes), updates them every frame, and shows a one-time hint per mechanic map (profile slice 'mech').
import { mapOf } from '../../sim/map';
import { t } from '../../ui/i18n';
import type { MsgId } from '../../ui/locales/en';
import { BeamButton, FloodChip, GateButton } from '../../ui/mechHud';
import { mapActionKeyId } from '../mechPick';
import { Toasts } from '../../ui/toasts';
import type { AppContext, Feature } from '../features';

interface MechData { v: 1; seen: string[] }

function init(ctx: AppContext): void {
  const { game, hudRoot } = ctx;
  const slice = ctx.profile.defineSlice<MechData>({
    key: 'mech',
    version: 1,
    defaults: () => ({ v: 1, seen: [] }),
    sanitize: (v) => {
      const seen = (v as MechData | null)?.seen;
      return { v: 1, seen: Array.isArray(seen) ? seen.filter((x): x is string => typeof x === 'string').slice(0, 16) : [] };
    },
  });
  let key = '';
  let chip: FloodChip | null = null;
  let gate: GateButton | null = null;
  let beam: BeamButton | null = null; // CAMPAIGN C
  let toasts: Toasts | null = null;
  let hinted = '';
  const mount = () => {
    const m = mapOf(game.state);
    if (m.key === key) return;
    key = m.key;
    chip?.dispose(); chip = null;
    gate?.dispose(); gate = null;
    beam?.dispose(); beam = null; // CAMPAIGN C
    const def = m.mechanic;
    if (def?.kind === 'flood') {
      const tc = hudRoot.querySelector<HTMLElement>('.blk.tc');
      if (tc) chip = new FloodChip(tc, def);
    } else if (def?.kind === 'gates') {
      const ab = hudRoot.querySelector<HTMLElement>('.blk.abil');
      if (ab) gate = new GateButton(ab, ab.querySelector('.cannon'), def, () => { if (game.mapAction(0).ok) ctx.audio.ui('click'); });
    } else if (def?.kind === 'beam') { // ── CAMPAIGN C ──
      const ab = hudRoot.querySelector<HTMLElement>('.blk.abil');
      if (ab) beam = new BeamButton(ab, ab.querySelector('.cannon'), def, () => { if (game.mapAction(mapActionKeyId(game.state)).ok) ctx.audio.ui('click'); });
    }
  };
  mount();
  ctx.onFrame(() => {
    mount();
    const s = game.state;
    chip?.update(s);
    gate?.update(s);
    beam?.update(s); // CAMPAIGN C
    // first visit of a mechanic map: one hint once the run is playing (skipped in scripted sessions)
    const m = mapOf(s);
    if (!m.mechanic || m.mechanic.kind === 'beam' || m.mechanic.kind === 'vents' || s.phase !== 'playing' || hinted === m.key || ctx.params.test || ctx.params.autoplay) return;
    hinted = m.key;
    if (slice.get().seen.includes(m.id)) return;
    slice.update((d) => { d.seen.push(m.id); });
    let hint: MsgId = m.mechanic.kind === 'grove' ? 'mech.grove.hint' : m.mechanic.kind === 'flood' ? 'mech.flood.hint' : 'mech.gate.hint';
    // ── CAMPAIGN D ──
    if (m.mechanic.kind === 'veins') hint = 'mech.vein.hint';
    // ── end CAMPAIGN D ──
    toasts ??= new Toasts(ctx.overlay);
    toasts.push({ kicker: t(`map.${m.id}`), title: t(hint), tier: 1 });
  });
}

export default { id: 'mech', order: 120, init } satisfies Feature;
