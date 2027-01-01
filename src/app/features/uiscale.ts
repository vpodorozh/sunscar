// UI scale, render scale and the Steam Deck preset (STEAM.md §4, §5, ST-C).
// UI scale is CSS `zoom` on the HUD root and overlay, never the canvas. `--ui-zoom` / `data-ui-zoom` on <html> let
// css/deck.css keep screen-positioned nodes (damage numbers, turret panel…) in real screen pixels.
import '../../ui/css/deck.css';
import { PRESETS } from '../device';
import type { AppContext, Feature } from '../features';
import type { UiScale } from '../settings';

/** Phones have their own layouts and no UI scale row (same query as css/settings.css). */
const PHONE = '(pointer: coarse) and (max-width: 520px), (pointer: coarse) and (max-height: 520px)';

/** Zoom factor: 'auto' is 150 % on Steam Deck, else 100 %. */
export function resolveUiScale(setting: UiScale, deck: boolean): number {
  return (setting === 'auto' ? (deck ? 150 : 100) : setting) / 100;
}

/** Canvas pixel ratio: the tier cap (1 on Deck) times the render-scale setting. */
export function resolvePixelRatio(devicePixelRatio: number, maxDpr: number, renderScale: number, deck: boolean): number {
  return Math.min(devicePixelRatio || 1, deck ? 1 : maxDpr) * renderScale;
}

/**
 * turretPanel.ts places its panel for an unzoomed 272 px box. Zoomed, it is wider and taller, so shift it (CSS
 * `translate`, on top of its transform) to stay beside the turret and between the top and bottom HUD blocks.
 */
function keepPanelClear(ctx: AppContext, panel: HTMLElement): void {
  const turret = ctx.game.focusTurret();
  // phones dock the panel as a sheet (no transform)
  if (!ctx.hudRoot.style.zoom || !turret || panel.classList.contains('hidden') || !panel.style.transform) {
    if (panel.style.translate) panel.style.translate = '';
    return;
  }
  const m = new DOMMatrixReadOnly(panel.style.transform);
  const w = panel.offsetWidth;
  const h = panel.offsetHeight;
  const p = ctx.rig.worldToScreen(turret.x, 2, turret.z);
  let x = p.x + 56;
  if (x + w > window.innerWidth - 12) x = p.x - w - 56;
  x = Math.max(8, x);
  let top = 8;
  let bottom = window.innerHeight - 8;
  for (const block of ctx.hudRoot.querySelectorAll(':scope > .tl, :scope > .tc, :scope > .tr, :scope > .build, :scope > .abil')) {
    const r = block.getBoundingClientRect();
    if (r.width === 0 || r.left >= x + w || r.right <= x) continue;
    if (r.top < window.innerHeight / 2) top = Math.max(top, r.bottom + 6);
    else bottom = Math.min(bottom, r.top - 6);
  }
  const y = Math.max(top, Math.min(bottom - h, p.y - h / 2));
  const next = `${Math.round(x - m.m41)}px ${Math.round(y - m.m42)}px`;
  if (panel.style.translate !== next) panel.style.translate = next;
}

function init(ctx: AppContext): void {
  const { settings, device, gfx, hudRoot, overlay } = ctx;
  const deck = device.deck === true;
  const html = document.documentElement;
  if (deck) html.dataset.deck = '';

  const applyUi = () => {
    const zoom = !deck && matchMedia(PHONE).matches ? 1 : resolveUiScale(settings.get().uiScale, deck);
    const value = zoom === 1 ? '' : String(zoom);
    if (hudRoot.style.zoom === value) return;
    hudRoot.style.zoom = value;
    overlay.style.zoom = value;
    if (value) { html.dataset.uiZoom = String(Math.round(zoom * 100)); html.style.setProperty('--ui-zoom', value); }
    else { delete html.dataset.uiZoom; html.style.removeProperty('--ui-zoom'); }
    window.dispatchEvent(new Event('sunscar:layout'));
  };
  const applyRender = () => {
    gfx.setPixelRatio(resolvePixelRatio(window.devicePixelRatio, PRESETS[device.tier].maxDpr, settings.get().renderScale, deck));
  };

  const panel = hudRoot.querySelector<HTMLElement>(':scope > .tpanel');
  if (panel) ctx.onFrame(() => keepPanelClear(ctx, panel));

  applyUi();
  // main.ts already applied the tier cap; touch the renderer only when something differs from it
  if (deck || settings.get().renderScale !== 1) applyRender();
  settings.subscribe((_s, key) => {
    if (key === 'uiScale' || key === null) applyUi();
    if (key === 'renderScale' || key === null) applyRender();
  });
}

export default { id: 'uiscale', order: 96, init } satisfies Feature;
