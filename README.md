<img src="assets/icon.svg" width="64" height="64" alt="">

# SUNSCAR — desert fortress defense (3D)

```bash
npm install
npm run dev        # open the printed URL, press Start
```

**Controls:** `1–6` pick turret → click a glowing pad · click turret to upgrade / branch / sell · `Space` call next wave early (bonus) ·
click/hold on the ground to fire the **Bastion Cannon** · `Q` then click: Orbital Lance · `E` Overcharge · `U` upgrade, `Z`/`C` branch, `X` sell, `T` target mode ·
`F` speed · `P`/`Esc` pause · `M` mute · `WASD` / drag / wheel = camera, `Home` reset.

**Phone:** tap a glowing pad, then a turret card (or card first, then pad) · tap a turret for upgrade / branch / target / sell ·
hold the ground to fire the Bastion Cannon and drag to aim · drag to pan, pinch to zoom, twist to rotate, crosshair button recentres ·
tap Orbital, then drag and release. Both orientations work; landscape shows more. Install: Safari → Share → **Add to Home Screen**
(Android Chrome: menu → **Install app**).

20 waves + endless. Giant worm boss on waves 10 and 20.

Dev: `npm test` (unit) · `npm run test:e2e` (`npm run e2e:mobile` for phones) · URL params `?seed=1&speed=2&wave=8&money=5000&autoplay&god`, `?stats` (local counters and event log).

`npm run build` ends with a bundle size report (warns above 400 KB gzip, fails above 600 KB; `npm run size` reprints it).
Portal iframe checks are the `portal-sizes` Playwright project; `npm run shots` refreshes `docs/screenshots/phase1/`.
`E2E_PORT=4201` moves the e2e preview server.
Docs: [design](docs/DESIGN.md) · [plan](docs/PLAN.md) · [balance](docs/BALANCE.md) · [screenshots](docs/screenshots/).
