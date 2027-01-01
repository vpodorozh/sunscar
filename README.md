<img src="assets/icon.svg" width="64" height="64" alt="">

# SUNSCAR — desert fortress defense (3D)

```bash
npm install
npm run dev        # open the printed URL, press Start
```

**Controls:** `1–6` pick turret → click a glowing pad · click turret to upgrade / branch / sell · `Space` call next wave early (bonus) ·
click/hold on the ground to fire the **Bastion Cannon** · `Q` then click: Orbital Lance · `E` Overcharge · `U` upgrade, `Z`/`C` branch, `X` sell, `T` target mode ·
`F` speed · `P` pause (`Esc` also works) · `M` mute · `WASD` / drag / wheel = camera, `Home` reset. Keys follow the physical
layout (AZERTY `A` pans like QWERTY `A`).

**Settings** (start and pause screens): volumes, screen shake (0 % also stops the cannon kick), reduce flashes, hit-stop,
damage numbers, start speed, quality. `prefers-reduced-motion` starts with shake off and flashes reduced.
**Progress** saves on this device: the run autosaves at every wave clear (**CONTINUE · WAVE N** on the start screen after
closing the tab), personal bests and grades per run. Pause → **EXPORT** gives a profile code to carry it to another
device (**IMPORT**); **RESET** wipes it. First visit plays a short guided opening (two free turrets, fire ring).

**Phone:** tap a glowing pad, then a turret card (or card first, then pad) · tap a turret for upgrade / branch / target / sell ·
hold the ground to fire the Bastion Cannon and drag to aim · drag to pan, pinch to zoom, twist to rotate, crosshair button recentres ·
tap Orbital, then drag and release. Both orientations work; landscape shows more. Install: Safari → Share → **Add to Home Screen**
(Android Chrome: menu → **Install app**).

**Modes** (start screen strip, remembered): **Skirmish** (10 waves, default) or **Siege** (20 waves) × **Recruit / Veteran /
Scorched**, plus optional **mutators** that multiply the score. Every mode continues into endless after the victory. Clean wins
earn **medals** per map × length × difficulty. Giant worm boss on waves 10 and 20.
**Arsenal** (start screen): spend **Cores** — earned by runs, medals, feats and the daily — on perks (equip up to 3 slots),
mutator unlocks and colour palettes; the FEATS tab tracks achievements.
**Daily Strike**: one seeded run per UTC day with fixed mutators; the first attempt counts (streak with a one-day grace per
week, Cores bonus), later ones are practice. **SHARE** on the over screen copies a result with a `?c=` link that replays the
same seed and options for a friend ("BEAT <score>").

Dev: `npm test` (unit) · `npm run test:e2e` (`npm run e2e:mobile` for phones) · URL params `?seed=1&speed=2&wave=8&money=5000&autoplay&god`, `?map=scar&len=siege&diff=scorched&mut=swarm,glass`, `?daily=YYYY-MM-DD` (another day is practice only, except with `?test`/`?debug`), `?stats` (local counters and event log).

`npm run icons` re-renders the app icons from the procedural mark in `scripts/make-icons.mjs`.
`npm run build` ends with a bundle size report (warns above 400 KB gzip, fails above 600 KB; `npm run size` reprints it).
Portal iframe checks are the `portal-sizes` Playwright project; `npm run shots` refreshes `docs/screenshots/phase1/`.
`E2E_PORT=4201` moves the e2e preview server.
Docs: [design](docs/DESIGN.md) · [plan](docs/PLAN.md) · [balance](docs/BALANCE.md) · [screenshots](docs/screenshots/).
