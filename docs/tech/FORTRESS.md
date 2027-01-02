# Fortress Works — a use for late-game Solite: design and technical plan

Owner feedback (playtest): "After a certain period of successful defending I accumulate so much money that I have no
use for it. Maybe add a mechanic of upgrading the base? Maybe converting it to some emeralds for upgrading the base?"

This document is the design and the implementation contract for one Opus engineer in **one worktree**
(`fortress/works`, branched from `main`). Every file, function and insertion point named below exists today unless
marked *new*. A second agent is adding three maps in another worktree (`docs/tech/MAPS2.md`); §12 lists every file
both touch and how to merge.

**Decision in one paragraph.** The fortress becomes upgradable during a run. Solite is smelted at the fortress into
**Oasite** (green crystal, `◆`) at a price that rises 4.5 % per crystal. Oasite buys tiers in three permanent tracks
(**ARRAY** turret damage, **BATTERY** wall guns, **BASTION** cannon power), refills **PLATING** (absorbs leaks) and
charges the **GREEN FLASH** (whole-map shockwave). Permanent tracks have no top tier but approach a ceiling; plating
and the flash are consumables, so Solite has a use on every wave of every run. Oasite lives **inside the run only**:
nothing converts to Cores, the profile is untouched. Everything is three new replay commands.

---

## 1. Measurement

Greedy bot (`src/sim/bot`), seeds 1–5, run continued into endless (Gauntlet boons picked by the bot) until the Core
fell. "Sink left" = cost of every purchase still open (empty pads of the bot plan, turret levels, branch, cannon).
"Saturation" = the wave after which sink left is 0. Numbers are medians at the moment a wave clears.

| Cell | Total sink | Saturation | Banked W10 | W15 | W20 | W25 | W30 | Falls at (banked then) |
|---|---|---|---|---|---|---|---|---|
| Scar · Siege · Veteran | ≈ 18.5k | W21 | 784 | 332 | 727 | 16,076 | – | W29–31 (26–39k) |
| Scar · Siege · Recruit | ≈ 18.5k | W19 | 704 | 427 | 2,197 | 18,814 | 49,851 | W30–36 (44–115k) |
| Glasspan · Siege · Veteran | ≈ 12.2k | **W13** | 661 | 2,330 | 9,006 | 24,139 | – | W23–30 (13–40k) |
| Glasspan · Siege · Recruit | ≈ 12.2k | **W13** | 731 | 2,761 | 10,632 | 27,199 | – | W27–31 (30–56k) |
| Glasspan · Skirmish · Recruit → endless | ≈ 12.2k | **W13** | 785 | 3,131 | 14,436 | 28,267 | 62,647 | W27–33 |
| Twin Maw · Siege · Veteran | ≈ 20k | W21 | 812 | 347 | 1,053 | 15,558 | – | W27–30 (19–34k); 2 of 5 seeds fall at W16 |
| Twin Maw · Siege · Recruit | ≈ 20k | W19 | 816 | 347 | 1,409 | 17,590 | – | W29–31 (31–49k) |
| any map · Scorched | – | never | < 300 | – | – | – | – | W10–14 (< 300) |
| Scar / Twin Maw · Skirmish · Veteran (10 waves) | – | never (14–15k of sink left at W10) | < 300 | – | – | – | – | – |

What it says:

1. The sink is **finite** (12–20k Solite per map) and income is not. After saturation Solite is dead weight.
2. **Glasspan is the worst case**: 14 pads, saturated at wave 13 of 20. A Siege run ends with 9–14k unspent; the
   player spends the last seven waves with nothing to buy. This is almost certainly what the owner played.
3. On The Scar and Twin Maw the campaign itself is tight (saturation lands on the finale), but **endless** is not:
   income is ≈ 2.7k per wave at W21–25 and ≈ 6k per wave at W26–30 (the endless budget grows 15 % per wave), so the
   bot dies with 26–115k in the bank. Losing with a full vault is the opposite of catharsis.
4. Before saturation the bot never holds more than ≈ 800 Solite. The early and mid game economy is fine and must
   not move. Scorched and Skirmish never saturate.
5. A human who builds fewer pads than the bot's full plan saturates earlier than these numbers.

Requirement that follows: an **unbounded** sink that switches on around saturation, costs more the more it is used,
and does not make turrets a worse buy before saturation.

---

## 2. Design

### 2.1 Oasite (`◆`, emerald green)

- **FORGE**: one tap converts Solite into 1 Oasite. Price of the next crystal: `round(360 × 1.045^forged)`, where
  `forged` counts every crystal forged this run.
- Oasite is held as a small integer and spent on the five fortress cards. No refund, no sell.
- Name: Solite is the sun crystal; Oasite is what the fortress grows from it (oasis + -ite). It is the only green in
  the HUD, always drawn with the `◆` glyph so it never relies on colour alone.

| Crystals forged | 1 | 5 | 10 | 20 | 30 | 40 | 50 | 60 |
|---|---|---|---|---|---|---|---|---|
| Price of that crystal | 360 | 429 | 535 | 831 | 1,290 | 2,004 | 3,112 | 4,833 |
| Total Solite so far | 360 | 1,969 | 4,424 | 11,294 | 21,962 | 38,530 | 64,260 | 104,217 |

Why a second currency and not Solite prices on the cards: the rising price is **shared by all tracks**, so going deep
in one track makes every other track dearer (a real choice), card prices stay tiny integers (`◆ 1`–`◆ 4`, readable on
a phone), and forging is its own beat: hold FORGE, the Solite counter drains, crystals clink out at rising pitch,
then one tap slams them into the fortress. Against it: one extra tap per purchase. Hold-to-repeat covers that.

At 15 % income growth per wave the steady state in endless is `ln 1.15 / ln 1.045 ≈ 3.2` crystals per wave, forever.

### 2.2 The five cards

Tier cost for the three permanent tracks: `1 + floor(tier / 3)` Oasite (tiers 1–3 cost 1, 4–6 cost 2, …).
**Rank** = ARRAY + BATTERY + BASTION tiers; it drives the fortress's look (§6) and unlocks the flash.

| Card | Effect of tier `n` | Formula | Cost | Limit |
|---|---|---|---|---|
| **ARRAY** | all turret damage | `× (1 + 0.45 × (1 − 0.91^n))`: +4.1 %, +7.7 %, +11.1 %, … +23.8 % at 8, ceiling +45 % | tier cost | none |
| **BATTERY** | wall guns | tiers 1–4 add one gun each; from tier 5 gun damage `× (1 + 4 × (1 − 0.9^(n−4)))`, ceiling × 5 | tier cost | none |
| **BASTION** | Bastion Cannon damage | `× (1 + 1.0 × (1 − 0.88^n))`: +12 %, +23 %, +32 %, … ceiling × 2 | tier cost | needs cannon level 3; off with No Bastion |
| **PLATING** | +2 plates | plates absorb leak damage before the Core; **boss leaks ignore plating** | `◆ 2` | holds at most `ceil(startCore / 2)` plates |
| **GREEN FLASH** | 1 charge | 0.5 s telegraph, then every enemy on the map loses 40 % of its max HP + shield (bosses 10 %), armour ignored, survivors stunned 1 s (bosses 0.3 s by the existing cap). Burrowed enemies are untouched | `◆ 4` | needs rank ≥ 6; holds 1 charge; 30 s between flashes |

Wall gun: hitscan, 7 damage, 4 shots/s (28 dps), range 16 from its gate, ground and air, armour pierce 0, targets
the enemy closest to the gate. Gun `i` belongs to gate `i mod gates.length` (Twin Maw splits them). Guns are not
turrets: storms, stuns, Overcharge, boons, ARRAY and map mechanics do not affect them. Four guns are 112 dps; at
tier 8, 266 dps; ceiling 560 dps (a maxed Scar build is ≈ 3.7k dps).

Design notes:

- **No Core repair.** A first draft healed the Core. Measured: the bot then finished Glasspan Siege Veteran at 20/20
  (band is ≤ 16) and Scorched runs that fall at W12 reached W20. A leak stays permanent; plating is bought ahead of
  the damage. A plated leak still counts as a leak (S grade, flawless medal and NO LEAKS are unchanged).
- **No bounty or income track.** The problem is too much Solite; a sink must not pay Solite back.
- **Ceilings, not caps.** Each permanent tier always adds something, but the sum is bounded while enemy budgets grow
  15 % per wave. PLATING and GREEN FLASH keep full value at any wave; their cost rises through the forge price.
- The existing cannon levels 2 and 3 (300 / 600 Solite, `upgradeCannon`) stay exactly as they are.

### 2.3 Currency placement: in-run only

| Option | Verdict |
|---|---|
| Oasite inside the run (this design) | **Yes.** Deterministic, lives in `GameState`, every action is a logged command |
| Leftover Solite or Oasite → Cores at run end | **No.** Surplus is largest on the easiest settings (Recruit endless: 115k), so it is a farm; the run-end payout is deliberately `min(20, score / 2500)`; and it would reward hoarding over spending, the opposite of the goal |
| Oasite kept between runs for a permanent base | **No.** Permanent base power breaks the ≤ 15 % meta cap (DESIGN §18) and makes dailies, operations and rivals unequal |
| New feats for fortress milestones | Not in this package: every feat needs a Steam achievement row and two icons (`steam/achievements.json`). Follow-up if wanted |

Consequences: **no profile slice, no migration**, no Arsenal change. Daily Strike, Operations, replays and rivals
stay fair because the fortress is the same for everyone and is part of the command log.

### 2.4 Score

`computeScore` and its weights do not change. There is no score for Oasite, rank or unspent Solite: money must not
buy score directly. Indirect effects, all deterministic: plating protects `W_CORE` (never above the starting Core),
the fortress carries endless runs 1–7 waves deeper (`W_WAVE`), the flash feeds `W_COMBO`. Prototype: endless scores
of the bot rise by roughly 10–60 %. Existing bests stay valid and will be beaten; Cores per run are capped at 20 as
before. Grades and medals are unchanged.

### 2.5 Interactions

| With | Rule |
|---|---|
| Difficulty, perks | same prices everywhere; no perk touches the fortress |
| No Bastion | BASTION card disabled (`disabled`) |
| Glass Core (Core 5) | plating cap is `ceil(5 / 2) = 3` |
| Budget (10 turrets) | unchanged; the fortress is the natural outlet |
| Gauntlet boons | multiply with ARRAY / BASTION through the same `RunMods` fields |
| Colossus plates, Bulwark wall | the flash is flagged as splash (bypasses the Bulwark wall) and goes through `BossBehavior.onHit` like any hit |
| Map mechanics (MAPS2) | independent; guns mount at the map's gates |

---

## 3. UI

Minimal text, numbers first. One new chip, one panel, two HUD readouts.

**Opening the panel** (`ui.fortOpen`):

| Input | How |
|---|---|
| Mouse | click the fortress model (ground point inside `MapDef.fortress.min/max` grown by 2 u, nothing armed, not targeting), or the FORT chip, or `B` |
| Touch | tap the fortress or the chip. A tap on the fortress never fires the cannon |
| Pad | `A` with the cursor on the fortress, or `LT + Y`. Focus moves into the panel (`FORGE` first; the flash card first when a charge is ready) |
| Close | `B` key again, `Esc`, pad `B`, the ✕, selecting a pad, arming a card |

The panel does not pause or slow the game. Opening it clears `ui.selectedPad`; selecting a pad closes it.

**FORT chip** (*new*, bottom-right ability block, after the BASTION button, `data-testid="fort-chip"`): fortress
glyph, `◆ n`, rank pips. It pulses green while `money ≥ 2 × forgePrice` (a surplus is building up) or while the
Oasite held already pays for a card. No tutorial text.

**Panel** (`data-testid="fort-panel"`, `data-focus-scope="fortress"`):

```
 FORTRESS   ▮▮▮▮▮▮▮▯▯▯  RANK 7                      ◆ 3   ✕
 [  FORGE  ◆    ◇ 489  ]                     (hold to repeat)
 ┌ ARRAY ──┐ ┌ BATTERY ┐ ┌ BASTION ┐ ┌ PLATING ┐ ┌ FLASH ───┐
 │  icon   │ │  icon   │ │  icon   │ │  icon   │ │  icon    │
 │  III    │ │  IV     │ │  —      │ │  4 / 10 │ │  READY   │
 │ +11→14% │ │ 4 guns  │ │ ▲▲▲ req │ │  +2     │ │  −40% HP │
 │  ◆ 2    │ │  ◆ 2    │ │  lock   │ │  ◆ 2    │ │  ◆ 4     │
 └─────────┘ └─────────┘ └─────────┘ └─────────┘ └──────────┘
```

- Each card is one button; the whole card buys. States: affordable (green edge), short (`◆ 1/2`, dim), locked
  (padlock + the requirement as pips: cannon level pips or `RANK 6`), full (PLATING at cap, FLASH charged).
- A card tapped while short shakes red and the FORGE button pulses. There is no auto-forge.
- FORGE repeats while held: first repeat after 350 ms, then every 140 ms, stops when unaffordable. Each repeat is one
  `forge` command.
- The flash card shows `READY` and fires on tap when a charge is held; otherwise it buys the charge.
- Layout: desktop and Deck (1280×800) a floating panel above the ability block, five cards in a row, cards ≥ 96 px
  wide. Phone portrait: bottom sheet (same docking rules as the turret panel sheet, `PHONE_QUERY`), FORGE full width,
  cards in a 3 + 2 grid. Phone landscape (max-height 520 px): right-hand sheet, cards as five compact rows
  (icon · tier · delta · price). Every target ≥ 44 px. Respect safe-area insets.
- Keys: `B` panel, `R` Green Flash (next to `Q` / `E`). The digit keys stay build hotkeys; inside the panel the
  keyboard uses focus (`Tab` / arrows) with `Enter` / `Space` on the focused card. `Space` must not call the wave
  while focus is inside the panel.
- Pad: `LT + X` fires the flash without opening the panel. `LT + Y` toggles the panel. Inside: d-pad / stick moves,
  `A` buys (held `A` on FORGE repeats), `B` closes. Glyphs through `src/ui/glyphs.ts` (two new `GlyphAction`s:
  `fort`, `flash`).

**HUD readouts** (injected by the feature, no edit in `hud.ts` besides one visibility change):

- Oasite counter `◆ n` under the Solite counter, hidden until the first forge (`data-testid="hud-oasite"`).
- Plating: a row of green pips under the Core pips (`data-testid="hud-plating"`); a pip shatters when it absorbs.
- A flash button appears in the ability block while a charge is held (`data-testid="flash-button"`), with the 30 s
  cooldown ring.
- `GREEN FLASH` centre callout on cast (make `Hud.showCallout` public; nothing else changes in `hud.ts`).

---

## 4. Sim contract

The sim stays pure. **Identity rule:** `GameState.fort` is absent until the first successful `forge`. A run without
fortress commands is byte-identical to today: golden fixture, `SERIAL_VERSION` and `SIM_VERSION` do not change.

### 4.1 Data (*new* `src/sim/data/fortress.ts`)

```ts
export const FORT_TRACKS = ['array', 'battery', 'bastion', 'plating', 'flash'] as const; // APPEND-ONLY (replay codes)
export type FortTrack = (typeof FORT_TRACKS)[number];
export const FORT = {
  forge: { base: 360, growth: 1.045 },
  tierBase: 1, tierStep: 3,                          // cost = tierBase + floor(tier / tierStep)
  array: { cap: 0.45, r: 0.91 },
  bastion: { cap: 1.0, r: 0.88, cannonLevel: 3 },
  battery: { guns: 4, dmg: 7, rate: 4, range: 16, cap: 4, r: 0.9 },
  plating: { cost: 2, plates: 2, capFrac: 0.5 },
  flash: { cost: 4, rank: 6, delay: 0.5, frac: 0.4, bossFrac: 0.1, stun: 1, cooldown: 30 },
} as const;
```

### 4.2 Types (`src/sim/types.ts`)

```ts
export interface FortState {
  oasite: number; forged: number;
  array: number; battery: number; bastion: number;   // permanent tiers
  plating: number;                                   // plates held
  charge: number;                                    // 0 | 1
  flashCd: number;                                   // seconds until the next flash may be cast
  flashT: number;                                    // telegraph left; -1 = none pending
  gunCd: number[];                                   // one entry per gun (length FORT.battery.guns)
  flashes: number;                                   // casts this run (stats, bot, e2e)
}
```

- `GameState`: add `fort?: FortState` after `draft`.
- `Snapshot`: add `fort: (FortState & { forgePrice: number; rank: number; platingCap: number }) | null`
  (`src/sim/snapshot.ts`: deep copy, `gunCd` copied).
- `FailReason`: unchanged (`money`, `invalid`, `maxLevel` for a full card, `disabled`, `cooldown`, `phase`).
- `src/sim/events.ts`: one new member appended to the union:
  `| { t: 'fort'; k: FortEventKind; a: number; b: number; x: number; z: number }` with
  `FortEventKind = 'forge' | 'fortify' | 'gun' | 'plate' | 'flashCast' | 'flash'`.

  | `k` | `a` | `b` | `x, z` |
  |---|---|---|---|
  | `forge` | price paid | Oasite held after | gate 0 |
  | `fortify` | index in `FORT_TRACKS` | new tier (plates held / charge for the consumables) | gate 0 |
  | `gun` | gun index | target enemy id | target position |
  | `plate` | damage absorbed | plates left | leak position |
  | `flashCast` | delay | 0 | gate 0 |
  | `flash` | kills | enemies hit | gate 0 |
- `src/sim/damage.ts` line 14: `HitSrc = TurretType | 'cannon' | 'orbital' | 'overload' | 'fort' | 'flash'`. Same
  widening of `src` in the `hit` event. `turretDmgMult` already returns 1 for `turretId < 0`. Grep every consumer
  of `src` / `killSrc` (`fx/juice.ts onHit`, `audio/sfx.ts`, `sim/data/feats.ts`, `ui/statsOverlay.ts`) and give the
  two new values a branch; feats must not count them as cannon kills.

### 4.3 Logic (*new* `src/sim/fortress.ts`)

May import `data/fortress`, `data/enemies`, `data/abilities`, `damage`, `economy`, `events`, `map`, `math`, `types`.
`enemies.ts` and `damage.ts` must **not** import it (ESM cycle, see PHASE3 P3-0): the leak hook reads `s.fort`.

```ts
export function forgePrice(s: GameState): number;            // round(base × growth^forged); forged = 0 without s.fort
export function tierCost(tier: number): number;
export function fortRank(s: GameState): number;
export function platingCap(s: GameState): number;            // ceil(s.mods.startCore × capFrac)
export function trackCost(s: GameState, t: FortTrack): { ok: true; cost: number } | { ok: false; reason: FailReason };
export function curve(c: { cap: number; r: number }, n: number): number; // 1 + cap × (1 − r^n)
export function gunDamage(s: GameState): number;
export function forge(s: GameState): Result;
export function fortify(s: GameState, t: FortTrack): Result;
export function fireFlash(s: GameState): Result;
export function updateFortress(s: GameState, dt: number): void;
```

- `forge`: `phase` unless countdown / playing; `trySpend(forgePrice)` else `money`; create `s.fort` on first use;
  `oasite++`, `forged++`; emit `fort/forge`.
- `fortify(t)`: `phase`; `invalid` for an unknown track; requirement check first (`disabled` for BASTION with
  `!mods.cannonEnabled`, `invalid` for BASTION below cannon level 3 and for FLASH below rank 6, `maxLevel` for
  PLATING at cap and FLASH with a charge held); then `money` when `oasite < cost` (no `s.fort` counts as 0 Oasite).
  Apply:
  - `array`: `m.turretDmgMult = m.turretDmgMult × curve(array, n + 1) / curve(array, n)`, then `array++`. Written
    into `s.mods` exactly like `applyBoon`, so `damage.ts` needs no new hook.
  - `bastion`: same on `m.cannonDmgMult` (already read by `cannonStats`).
  - `battery`: `battery++`.
  - `plating`: `plating = min(cap, plating + 2)`.
  - `flash`: `charge = 1`.
  Emit `fort/fortify`.
- `fireFlash`: `phase`; `invalid` without a charge; `cooldown` while `flashCd > 0` or a telegraph is pending. Sets
  `charge = 0`, `flashT = delay`, emits `fort/flashCast`.
- `updateFortress` (no-op without `s.fort`):
  1. `flashCd` down. If `flashT ≥ 0`: count down; at ≤ 0 set `flashT = -1`, `flashCd = cooldown`, `flashes++`; for
     every enemy with `hp > 0 && !burrowed`, in array order over a copy of the list:
     `applyDamage(s, e, (boss ? bossFrac : frac) × (e.maxHp + e.maxShield), { src: 'flash', turretId: -1, armorPierce: 1, splash: true })`,
     then `applyStun(e, stun)` on survivors. Emit `fort/flash`.
  2. Guns `i < min(guns, battery)`: `gunCd[i]` down; when ≤ 0 pick the target: `isTargetable`, within `range` of
     `mapOf(s).gates[i % gates.length]`, least `laneLength − dist`, ties by lower id. Hit with
     `applyDamage(s, e, gunDamage(s), { src: 'fort', turretId: -1 })`, set `gunCd[i] = 1 / rate`, emit `fort/gun`.
     A new gun starts with `gunCd = i × 1 / (rate × guns)` so the four guns do not fire in unison.
- Kills by guns and the flash go through the normal deaths phase (bounty, combo, wave clear).

### 4.4 Hook sites (mark each with `// fort:`)

| File | Where | Change |
|---|---|---|
| `src/sim/step.ts` | after `updateTurrets(s, dt)` (step 6), before projectiles | `if (s.fort) updateFortress(s, dt);` |
| `src/sim/enemies.ts` | `leakEnemy`, replacing the `coreHp` line | `let dmg = def.leak; const f = s.fort; if (f && f.plating > 0 && !def.boss) { const a = Math.min(f.plating, dmg); f.plating -= a; dmg -= a; emit(s, { t: 'fort', k: 'plate', a, b: f.plating, x: e.x, z: e.z }); }` then the existing line with `dmg`; the `leak` event carries the reduced `dmg` |
| `src/sim/commands.ts` | end of file | `forge(s)`, `fortify(s, track)`, `fireFlash(s)` wrappers that delegate to `sim/fortress.ts` (keeps `import * as cmd` users working) |
| `src/sim/serialize.ts` | `deserialize`, after the `mods` block | if `s.fort` is present and not a plausible `FortState` (numbers, `gunCd` array), return `null`. No version change |
| `src/sim/snapshot.ts` | end of the literal | `fort` copy |
| `src/sim/index.ts` | exports | re-export `sim/fortress` and `data/fortress` if the index lists modules |

### 4.5 Replay (`src/sim/replay.ts`, `src/app/replayCode.ts`)

- `Command`: add `{ c: 'forge' }`, `{ c: 'fortify'; track: FortTrack }`, `{ c: 'fireFlash' }`.
- `COMMAND_CODES`: append `'forge', 'fortify', 'fireFlash'` **after everything on `main` at merge time** (MAPS2
  appends `'mapAction'`; see §12). Add `FORT_TRACK_CODES: readonly FortTrack[] = FORT_TRACKS` (append-only).
- `validateCommand`: `forge` / `fireFlash` join the no-argument case; `fortify` requires `track` in
  `FORT_TRACK_CODES`. `applyCommand`: three cases.
- `replayCode.ts`: encoder `case 'fortify': w.u8(FORT_TRACK_CODES.indexOf(cmd.track))`; decoder
  `cmd = { c: name, track: idx(FORT_TRACK_CODES, rd.u8()) }`. `forge` / `fireFlash` have no payload (they fall in
  with `start`).
- **Versioning.** `SIM_VERSION` stays 1: old logs replay identically (identity rule), so every existing link still
  verifies. A link with the new opcodes opened on an older build fails to decode and shows as invalid, the same
  trade MAPS2 makes; no opcode or track index may ever be reused or reordered after release.
- Limits: `MAX_COMMANDS` (20,000) is far above any real run (the bot forges < 80 crystals by W40).

### 4.6 App layer

| File | Change |
|---|---|
| `src/app/game.ts` | `UiState.fortOpen: boolean` (default false); next to `castOvercharge`: `forge()`, `fortify(track)`, `fireFlash()` through `this.exec('forge' / 'fortify' / 'flash', …)`; `restart` / new state resets `fortOpen` |
| `src/app/debugHook.ts` | `forge()`, `fortify(track)`, `fireFlash()`, `openFortress(on)`; `getState().fort` comes with the snapshot |
| `src/app/input.ts` | `KeyAction` + `KEYMAP`: `'fort'` on `KeyB`, `'flash'` on `KeyR`; `dispatchAction`: `fort` toggles `ui.fortOpen` (clears `selectedPad`, `armed`, `targeting`), `flash` calls `game.fireFlash()`; `cancel` also closes the panel first. New export `inFortress(game, x, z)`. Touch `tap` and mouse `pointerdown` (button 0): after the pad branch and before `fireCannon`, `if (ui.armed === null && inFortress(game, g.x, g.z)) { ui.fortOpen = true; ui.selectedPad = null; return; }`. Touch `pointerdown`: `holdAllowed` is false on the fortress. Selecting a pad sets `fortOpen = false` |
| `src/app/pad/actions.ts` | `padConfirm`: when `hoverPad === null`, `ground` inside the fortress → `ui.fortOpen = true`, outcome `'fortress'`; `padCancel`: closes the panel before deselecting |
| `src/app/features/pad.ts` | `LT + Y` → `dispatch('fort')`, `LT + X` → `dispatch('flash')` (checked before the plain `X` / `Y` actions) |
| `src/app/features/padnav.ts` | one scope before `pause`: `{ id: 'fortress', root: () => q('#fort-panel', hudRoot), open: …, initial: flash card when charged else FORGE, back: () => { game.ui.fortOpen = false; }, padOnly: true }` |
| *new* `src/app/features/fortress.ts` | builds the chip, panel and HUD readouts, syncs them from `game.state` in `ctx.onFrame`, plays UI sounds from command results, hold-to-forge timers, callout |
| *new* `src/ui/fortressPanel.ts`, `src/ui/css/fortress.css` | the panel (same construction style as `turretPanel.ts`; re-render only when a key string changes) |
| `src/ui/glyphs.ts` | `GlyphAction` + `FIXED`: `fort: { key: 'B', pad: ['lt', 'y'] }`, `flash: { key: 'R', pad: ['lt', 'x'] }` |
| `src/ui/icons.ts` | five card icons + the `◆` glyph (inline SVG, same style as the existing set) |
| `src/ui/hud.ts` | `showCallout` becomes public. Nothing else |

---

## 5. Bot

*New* `src/sim/bot/fort.ts`, called from `botTick` after `useAbilities` and before `spend`:
`if (bot.opts.upgrades && bot.opts.fortress !== 'off') botFort(bot, s, sc);`

`BotOptions.fortress?: 'surplus' | 'rush' | 'off'` (default `'surplus'`). Every command goes through `botCmd`
(`{ c: 'forge' }`, `{ c: 'fortify', track }`, `{ c: 'fireFlash' }`) so recorded bot runs replay.

- **Flash:** a charge is held, no cooldown, and (`sc.panic`, or `sc.bossInReach` with ≥ 8 targetable enemies) → fire.
- **`surplus`** (the reference player): does nothing until the run is *saturated*: every turret at level 4, no
  empty pad left in `botPlan(s)` (or the pad limit reached), cannon at level 3 (or disabled). Then one action per
  tick: pick a target card, fortify if the Oasite is there, else forge if `money ≥ forgePrice`.
  Target order: FLASH when it can be bought; PLATING when `coreHp < startCore` and below the cap; else the
  permanent track with the fewest tiers among those that can be bought, ties ARRAY → BATTERY → BASTION.
- **`rush`** (balance guard only): before saturation, from wave 8, buys ARRAY up to tier 3 ahead of turret upgrades;
  afterwards behaves like `surplus`.
- Build-only runs (`upgrades: false`) never touch the fortress, so "build-only loses every seed" keeps its meaning.
- `tests/unit/golden.test.ts` passes `{ fortress: 'off' }`. The fixture is **not** re-recorded.

---

## 6. Render, fx, audio

*New* `src/render/fortressWorks.ts`: `buildFortressWorks(f: Fortress): FortressWorks` with
`sync(fort: FortState | null, map: MapDef, dt: number, time: number)`, `gunMuzzle(i, out)`, `dispose()`. Everything
is derived from the state each frame, so a restart, a resume and a replay all show the right fortress. Children of
`f.model`, so `placeFortress` moves them. Colour constant `OASITE = 0x35f0a0` lives in this file (FX palettes never
recolour it).

`src/render/fortress.ts`: `Fortress` gains `gateFrames: { x: number; z: number; ry: number }[]` (model frame; index
0 = `MODEL_GATE`, `ry` 0; the rest pushed in the `map.gates.slice(1)` loop of `placeFortress`). No other change.

| State | Visual (model frame, The Scar; tune by eye) |
|---|---|
| BATTERY guns 0–3 | twin-barrel pods on brackets. Single gate: tower fronts `(45.7, 9.0, ±7.2)`, then the main block's shoulders `(52.5, 8.2, ±7.6)`. Two gates: guns 1 and 3 on the second gate module at gate-local `(−1.9, 9.0, ±7.2)`. A pod rises out of a hatch (0.35 s, overshoot) when bought and yaws to its last target. Tier ≥ 5: barrels lengthen and gain a green glow strip, one step per 2 tiers up to 4 steps |
| ARRAY | a lattice mast with a rotating dish on the rear mast base `(61, 18.6, −4)`; one emerald ring segment per tier (up to 8) around the core housing; a faint ground ring sweeps out to 30 u every 4 s (off with reduced motion) |
| BASTION | sleeve rings along `gunBarrel` (one per tier, up to 6), a muzzle brake at tier 3, the amber barrel strip covered by a green one |
| PLATING | one green-edged armour slab per plate on the side walls (`z = ±10.0`, `x` 49…61, `y` 3.4; 8 slots a side). Pops in on purchase, shatters into debris on absorb |
| Rank 1 / 3 / 6 / 10 / 15 | Oasite crystal clusters (emissive octahedra) grow on the core housing and wall tops; the core crystal at `(59.5, 14.2)` shifts from Solite blue to emerald |
| Flash charge | a tall emerald spire above the core, pulsing; flares white-green during the telegraph |

Instancing: one `InstancedMesh` each for plates, crystals and ring segments. Budget ≤ 6 draw calls and ≤ 3k
triangles in total, no new lights on `mobile-low` (glow comes from the emissive material and bloom).

**Fx** (*new* `src/fx/fortressFx.ts`; `src/fx/juice.ts` gets `case 'fort': this.fortFx.onEvent(e, s); break;` in
`handle`, one `this.fortFx.update(s, dt)` in the per-frame update, and constructs it from `this.d.fortress` and
`this.d.scene`):

| Event | Juice |
|---|---|
| `forge` | Solite motes stream from the HUD corner of the screen into the gate, a crystal pops above the core with a green spark burst, trauma 0.08 |
| `fortify` (permanent) | hit-stop 60 ms, trauma 0.25, a green shock ring on the fortress, the new part slams in with dust; at a rank threshold also a post flash `(0.2, 0x35f0a0)` |
| `gun` | thin green tracer from `gunMuzzle(a)` to the target, 2-frame muzzle flash, small hit spark; no shake. Budget: drop tracers beyond 12 per second on `mobile-low` |
| `plate` | slab shatters (debris pool), short green flash on the Core block instead of the red Core hit |
| `flashCast` | spire flare, rising ground glow, camera push-in 3 % |
| `flash` | hit-stop 140 ms, trauma 0.8, post flash `(0.45, 0x35f0a0)`, a ground ring expanding from the fortress to 140 u in 0.6 s, every surviving enemy tints green for 1 s. Per-hit sparks and damage numbers for `src: 'flash'` are capped at 40 (up to 350 enemies are hit in one step). Reduced motion: no ring animation, no push-in, flash alpha halved |

**Audio** (*new* `src/audio/fort.ts` with `FORT_SFX: Record<FortEventKind, …>`; `src/audio/sfx.ts` gets
`case 'fort': FORT_SFX[ev.k]?.(e, { pan: pan(ev.x, ev.z), pitch: 1 }, ev); break;`): `forge` a glassy anvil clink,
+1 semitone for each forge within 1 s of the last (cap +12); `fortify` a heavy mechanical lock plus a rising fifth;
`gun` a short dry tick, at most 10 per second, −12 dB; `plate` metal-and-glass shatter; `flashCast` a 0.5 s rising
whine; `flash` sub-bass drop, bright shimmer tail, 300 ms music duck. All synthesised (`src/audio/synth.ts` voices).

---

## 7. Strings

Add to `src/ui/locales/en.ts` and translate in the other eight catalogs (`de es fr ja pl pt tr uk`; key parity is
tested; mark machine translations `// review` like the existing entries). `OASITE` stays untranslated except for
script (ja: オアサイト, uk: ОАЗИТ).

| Key | en |
|---|---|
| `fort.title` | FORTRESS |
| `fort.rank` | RANK {n} |
| `fort.oasite` | OASITE |
| `fort.forge` | FORGE |
| `fort.array` / `fort.battery` / `fort.bastion` / `fort.plating` / `fort.flash` | ARRAY / BATTERY / BASTION / PLATING / GREEN FLASH |
| `fort.array.line` | +{n}% turret damage |
| `fort.battery.guns` | {n} wall guns |
| `fort.battery.line` | +{n}% gun damage |
| `fort.bastion.line` | +{n}% cannon damage |
| `fort.plating.line` | {n} / {max} plates |
| `fort.flash.line` | −{n}% enemy HP |
| `fort.ready` | READY |
| `fort.full` | FULL |
| `fort.needRank` | RANK {n} |
| `fort.chipTitle` | Fortress ({key}) |
| `fort.flashTitle` | Green Flash ({key}) |
| `fort.close` | Close |
| `callout.flash` | GREEN FLASH |

---

## 8. Balance

Prototype (the sim copied to a scratch folder with §4 implemented in its simplest form and the `surplus` bot; the
engineer must re-measure with the real implementation and record the tables in `docs/BALANCE.md` §9).

**Bands (`npm run balance`, seeds 1–10): no data table changes.** The `surplus` bot only acts after saturation, so
17 of 18 cells are identical to today. Glasspan · Siege · Veteran spends a median of 16 crystals (rank 5) and ends
with Core 8–14 of 20 (today 2–11; band ≤ 16, wins 10/10). Glasspan · Siege · Recruit spends 18 crystals, Core 30/30.

**Early fortress is not a better buy than turrets.** `rush` bot, seeds 1–5:

| Cell | Greedy today | `rush` |
|---|---|---|
| Scar · Siege · Veteran | 5/5, Core 8 | 5/5, Core 8 |
| Glasspan · Siege · Veteran | 5/5, Core 2–11 | 5/5, Core 8–11 |
| Twin Maw · Siege · Veteran | 3/5 | 0/5 (falls W15–18) |
| Siege · Scorched, all maps | falls W12 / W13 / W14 | same waves |

With the first draft's cheaper numbers (forge 250 × 1.05^n, ARRAY ceiling +50 %, 10-damage guns) the same bot took
Scar Scorched from W12 to W20 in 3 of 5 seeds. That is why the base price is 360 and the guns are weak.

**Endless** (Siege, continued, seeds 1–5):

| Cell | Falls at today | With the fortress | Banked at the fall | Crystals | Flashes |
|---|---|---|---|---|---|
| Scar · Veteran | 29–31 | 31–38 | 0.7–3.8k (was 26–39k) | 42–66 | 2–7 |
| Scar · Recruit | 30–36 | 35–40 | 1.0–7.4k (was 44–115k) | 57–74 | 4–6 |
| Glasspan · Veteran | 23–30 | 27–33 | 0.2–2.4k (was 13–40k) | 32–49 | 1–6 |
| Glasspan · Recruit | 27–31 | 30–36 | 0.1–4.5k | 45–62 | 2–7 |
| Twin Maw · Veteran (seeds that reach endless) | 27–30 | 29–30 | 1.1–1.4k | 34–38 | 3 |
| Twin Maw · Recruit | 29–31 | 30–36 | 0.3–3.6k | 42–61 | 1–6 |

The surplus is spent, and endless still ends in the 30s.

**New bands** (`tests/balance/bands.ts`, a `FORTRESS` block; tune `FORT` numbers, not the bands, if they fail):

| Band | Value |
|---|---|
| Existing matrix | unchanged and enforced with the `surplus` bot |
| `endlessFall` (Siege wins continued, seeds 1–5, per handcrafted map) | Veteran: every run falls in waves 24–42; Recruit: 28–46 |
| `bankAtFall` | ≤ 10,000 Solite in every such run |
| `rushNotBetter` (Siege · Veteran, seeds 1–5) | `rush` wins ≤ greedy wins + 1, and no `rush` win ends above 0.8 × startCore |
| `rushScorched` (Siege · Scorched, seeds 1–5) | `rush` loses every seed inside the cell's Scorched wave band |

Tuning order if a band fails: `forge.base`, then `forge.growth`, then the track ceilings. Never the wave or turret
tables (that would move the golden fixture and `SIM_VERSION`).

---

## 9. Tests

**Unit** (*new* `tests/unit/fortress.test.ts` unless noted):

1. `forgePrice` matches the table in §2.1 for 0, 4, 9, 19, 59 forged; `tierCost`; `curve` values from §2.2.
2. `forge`: `money` when short, creates `s.fort`, emits `fort/forge`, `phase` in menu / won / lost.
3. `fortify`: each requirement and fail reason; Oasite is deducted; ARRAY tier 3 leaves
   `mods.turretDmgMult ≈ curve(3)` and multiplies with a Hot Rounds stack; BASTION changes `cannonStats(s).damage`.
4. Plating: absorbs a raider leak (Core unchanged, `stats.leaks` + 1, `fort/plate`), a Leviathan leak ignores it,
   cap per difficulty and Glass Core, `maxLevel` at cap.
5. Guns: nothing below tier 1; gun targets the enemy nearest the gate inside range 16, ignores burrowed; Twin Maw
   gun 1 covers gate 1; damage follows tier; `hit.src === 'fort'`, not multiplied by `turretDmgMult`.
6. Flash: 0.5 s delay; 40 % / 10 % of max HP + shield; burrowed untouched; bypasses a Bulwark wall; survivors
   stunned; charge, cooldown and `cooldown` / `invalid` fails.
7. Identity: a bot run with `fortress: 'off'` has `s.fort === undefined` and serialises byte-equal to `main`'s output
   for the same seed (compare `serialize` length and a hash recorded in the test from the pre-change build).
8. `serialize` → `deserialize` round trip with a populated `fort`; a garbage `fort` is rejected; a save without
   `fort` loads.
9. `tests/unit/replay.test.ts`, `replayCode.test.ts`: the three commands validate, encode and decode; a recorded
   bot run that uses all three (Glasspan Siege seed 1 continued to W26) is `verified`; unknown track rejected; every
   pre-existing fixture link still decodes and verifies.
10. Bot: `surplus` issues no fortress command before saturation; `upgrades: false` never does; target order.
11. `tests/unit/i18n.test.ts` key parity covers the new keys; `purity.test.ts` covers the new sim files;
    `pad-actions.test.ts`: `padConfirm` on the fortress, `padCancel` order; `keymap.test.ts`: `B`, `R`;
    `pad-glyphs.test.ts`: the two new actions; `feats.test.ts`: a gun or flash kill is not a cannon kill.
12. `tests/unit/fx.test.ts`: `fort` events do not throw with a stub fortress; the flash spark cap holds.

**Balance**: *new* `tests/balance/fortress.test.ts` for the bands in §8; the existing matrix must pass untouched.
`tests/unit/balance.test.ts` (fast subset) keeps passing with the default bot.

**E2E** (*new* `tests/e2e/fortress.spec.ts`, Playwright; debug params `?seed=1&money=6000` where money is needed):

1. Mouse: chip opens the panel; FORGE twice; ARRAY card; `getState().fort` shows `forged 2`, `array 1`, money down
   by 360 + 376; `mods.turretDmgMult` ≈ 1.0405; the chip shows `◆ 1`.
2. Click on the fortress model opens the panel and does not fire (`abilities.cannon.cd === 0`).
3. Hold FORGE for 1 s forges ≥ 4 crystals and stops when Solite runs out.
4. Keyboard: `B` toggles, `Esc` closes, `Space` on a focused card buys and does not call the wave, `R` fires a held
   charge (`fort.flashT ≥ 0`, then `flashes === 1`).
5. Gamepad (`tests/e2e/pad.ts` virtual pad): `LT + Y` opens with focus on FORGE; `A` forges; d-pad right + `A` buys;
   `B` closes; cursor on the fortress + `A` opens; `LT + X` fires.
6. Touch project (`mobile.spec.ts` devices): tap on the fortress opens the sheet; at 360×740 and 640×360 and at
   1280×800 (Deck) the panel is inside the viewport, every card ≥ 44 px, no overlap with the build bar, the call
   button or the ability block.
7. Resume: reload mid-run, `fort` is restored and the fortress shows the same guns and plates.
8. Replay: a finished run with fortress commands opens in the Watch view and shows VERIFIED; the fortress visuals
   follow the playback.
9. Reduced motion: flash runs with no ring animation; no errors in `__game.errors`.
10. `tests/e2e/perf.spec.ts`: one flash with 300 enemies alive keeps the `mobile-low` frame budget of that spec.
11. `@shots`: panel at the three sizes, a rank-10 fortress, the flash frame.

---

## 10. Work order (commit per milestone; gate after each: `npm run typecheck`, `npm test`, `npm run build`)

| # | Milestone | Gate |
|---|---|---|
| M1 | `data/fortress.ts`, `fortress.ts`, types, events, hooks, commands, replay + replayCode, serialize, snapshot, unit tests 1–9 | golden fixture unchanged |
| M2 | Bot (`bot/fort.ts`), bands, `tests/balance/fortress.test.ts`; tune `FORT` until every band holds | `npm run balance` |
| M3 | `Game` wrappers, debug hook, input, pad, focus scope, panel, chip, HUD readouts, strings (en) | e2e 1–6 |
| M4 | `fortressWorks.ts`, `fortressFx.ts`, `audio/fort.ts` | e2e 7–10, perf |
| M5 | Eight locale catalogs, `@shots`, docs: DESIGN §7 (economy row), new §19 "Fortress Works", §9 controls; BALANCE §9 with the measured tables | full `npm run test:e2e` |

GREEN FLASH is the only part that can be cut without touching the rest (drop the card, `fireFlash`, its fx); do not
cut it unless M4 runs over.

---

## 11. Acceptance

1. A run that never forges is byte-identical to `main` (golden fixture untouched, `SIM_VERSION` 1, `SERIAL_VERSION` 1,
   every existing replay link verifies).
2. `npm run balance` passes: the old matrix with the new default bot, and the four fortress bands.
3. In a Glasspan Siege Veteran bot run the bank at each wave clear stays under 4,000 Solite after wave 14, and in every endless run
   of §8 the bank at the fall is ≤ 10,000.
4. A recorded run using forge, fortify and the flash verifies headless and in the Watch view; it resumes after a
   reload with the same fortress.
5. The panel opens by clicking / tapping the fortress, by the chip, by `B`, and by pad (`A` on the fortress,
   `LT + Y`); it is fully usable with a controller alone and with touch alone at 360×740, 640×360 and 1280×800.
6. Every purchase changes the fortress model visibly and plays its fx and sound; guns fire visible tracers; plates
   shatter; the flash covers the map. No new console errors; perf spec passes.
7. All nine locale catalogs have the new keys; no string overflows its card at 360 px width in `de` and `ja`.
8. No profile slice, Arsenal, score weight, wave table or turret table changed.

---

## 12. Files shared with MAPS2 (concurrent worktree)

Both branches only append or insert at different places in these files; the second branch to merge rebases.

| File | MAPS2 | This package | Merge rule |
|---|---|---|---|
| `src/sim/replay.ts`, `src/app/replayCode.ts` | `mapAction` command | `forge`, `fortify`, `fireFlash` | Keep both. Opcodes are appended in merge order; nothing is released between the merges, so the order is free until then. Tests build their replay fixtures at run time, never from literal opcode bytes |
| `src/sim/events.ts` | `mech` member at the end of the union | `fort` member at the end | keep both |
| `src/sim/types.ts` | `mech` on `GameState` / `Snapshot`, `MapDef.mechanic` | `fort` on `GameState` / `Snapshot`, `FortState` | keep both |
| `src/sim/step.ts` | after the countdown block; after `applyAuras` | after `updateTurrets` | different lines |
| `src/sim/enemies.ts` | `moveEnemies` (fork) | `leakEnemy` | different functions |
| `src/sim/damage.ts` | body of `turretDmgMult` | `HitSrc` type only | different lines |
| `src/sim/commands.ts`, `src/sim/snapshot.ts` | appended export / field | appended exports / field | keep both |
| `src/sim/bot/index.ts` | `mapActions` option, `botMech` call | `fortress` option, `botFort` call | keep both; order `useAbilities`, `botMech`, `botFort`, `spend` |
| `src/app/game.ts`, `debugHook.ts`, `input.ts` | `mapAction`, `KeyG` | three wrappers, `fortOpen`, `KeyB`, `KeyR` | keep both |
| `src/app/features/pad.ts` | one free button for `mapAction` | `LT + X`, `LT + Y` chords | if MAPS2 took one of these chords, move the flash to `LT + B` and report it. As built (1.1.0): MAPS2's gate moved to `LT + A` instead; both fortress chords are unchanged |
| `src/fx/juice.ts`, `src/audio/sfx.ts` | `case 'mech'` | `case 'fort'` | adjacent lines, keep both |
| `src/ui/locales/*.ts` | `map.*`, `mech.*` | `fort.*`, `callout.flash` | append blocks, keep both |

Not touched here: `src/main.ts`, `src/render/world.ts`, `terrain.ts`, `props.ts`, `sky.ts`, `turretPanel.ts`,
`wavePreview.ts`, `ids.ts`, map and wave data. After both branches are on `main`, the integrator reruns
`npm run balance`: the new maps were tuned without the fortress, and a map with few pads (like Glasspan) will see the
bot spend surplus before its finale. Expected effect from Glasspan: median Core + 1, no win-rate change.

---

## 13. As integrated (1.1.0, with MAPS2)

- **Opcodes**: `mapAction` 14 (MAPS2 merged first), then `forge` 15, `fortify` 16, `fireFlash` 17. `SIM_VERSION`
  stays 1: a run without these commands plays exactly as in 1.0.0 (golden fixture and the committed Scar replay
  still verify). `tests/unit/release11.test.ts` pins the table and keeps a committed Nightbloom replay link that uses
  both families (`tests/unit/fixtures/replay-nightbloom-fort.json`).
- **Pad**: the fortress chords are unchanged (`LT + Y` panel, `LT + X` flash). MAPS2's gate moved from `LT + Y` to
  `LT + A`. A on the doors still switches the gate. Chord legends in ability chips stack vertically and the chip icon
  steps right (`pad.css`). On the Deck they render at 20 px, so the LT label is 12.5 screen px. The LT / RT glyph
  body is wider (x 2–22), so the label clears the outline.
- **Build bar**: the ability block with GATE + FORT chip + a held flash is seven buttons wide. `Hud.fitBuildBar`
  anchors the build bar left and lets it scroll when the two would overlap. This applies to desktop, Deck and phone
  landscape; the pad LB / RB caps stay pinned.
- **Draw calls**: 5. The BASTION sleeves, muzzle brake and strip are one barrel-local merged mesh, rebuilt when the
  tier changes. Before, they were two instanced meshes.
- **Bundle**: the fortress put the entry over the 400 KB gzip target (436 KB with all nine catalogues). Only English
  is bundled now; `loadCatalog()` fetches the active locale before the UI is built. Initial download is 396 KB
  (web), 399 KB (Steam). The size report counts the largest locale chunk once.
- **Balance**: the fortress bands (`FORTRESS.maps`) cover the three MAPS2 maps as well; see `docs/BALANCE.md` §10.
  The Drowned Wadi's young Leviathan went from `young: 2.0` to `2.5` (`WADI_KNOBS`). With the fortress, the surplus
  and rush bots could kill it before it leaked and win Veteran at Core 20, above the band. Fortress-off results on
  the Wadi are unchanged.
- **Screenshots**: `docs/screenshots/maps2/<device>-<map>-fortress.png` and `<device>-nightbloom-fortpanel.png`
  (desktop, iPhone portrait, iPhone landscape, Deck). Deck HUD and panel: `docs/screenshots/steam/fortress-*`.
