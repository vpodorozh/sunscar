// Plain error page (ST-A, docs/tech/STEAM.md §4 "Errors"): shown when WebGL cannot start or the renderer crashed
// twice. Served by main at app://sunscar/__sunscar/error?kind=webgl|crash (same origin, so the preload's QUIT works).
// Strings come from the ST-A block of the locale catalogues, chosen by the system locale.
import { de } from '../src/ui/locales/de';
import { en, type Catalog } from '../src/ui/locales/en';
import { es } from '../src/ui/locales/es';
import { fr } from '../src/ui/locales/fr';
import { ja } from '../src/ui/locales/ja';
import { pl } from '../src/ui/locales/pl';
import { pt } from '../src/ui/locales/pt';
import { tr } from '../src/ui/locales/tr';
import { uk } from '../src/ui/locales/uk';

export type ErrorKind = 'webgl' | 'crash';

export const ERROR_PATH = '/__sunscar/error';

const CATALOGS: Record<string, Catalog> = { de, en, es, fr, ja, pl, pt, tr, uk };

/** BCP 47 tag → one of the catalogues (language part only), English otherwise. */
export function pickCatalog(locale: string | undefined): { lang: string; cat: Catalog } {
  const lang = String(locale ?? '').toLowerCase().split(/[-_]/)[0] ?? '';
  return Object.hasOwn(CATALOGS, lang) ? { lang, cat: CATALOGS[lang]! } : { lang: 'en', cat: en };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const errorKind = (v: string | null): ErrorKind => (v === 'crash' ? 'crash' : 'webgl');

export function errorPageHtml(kind: ErrorKind, locale: string | undefined): string {
  const { lang, cat } = pickCatalog(locale);
  const title = kind === 'webgl' ? cat['desk.err.webglTitle'] : cat['desk.err.crashTitle'];
  const body = kind === 'webgl' ? cat['desk.err.webglBody'] : cat['desk.err.crashBody'];
  return `<!DOCTYPE html>
<html lang="${esc(lang)}"><head><meta charset="utf-8"><title>SUNSCAR</title>
<style>
html,body{margin:0;height:100%;background:#0b0806;color:#f3e6d2;font:16px/1.5 system-ui,sans-serif}
main{max-width:560px;margin:0 auto;padding:12vh 24px;display:flex;flex-direction:column;gap:16px}
h1{font-size:22px;letter-spacing:.08em;margin:0;color:#ff8a3d}
p{margin:0;color:#d8c8b0}
button{align-self:flex-start;margin-top:8px;font:600 15px/1 system-ui,sans-serif;letter-spacing:.1em;padding:14px 28px;
background:#ff8a3d;color:#1a0f08;border:0;border-radius:4px;cursor:pointer}
button:focus-visible{outline:2px solid #ffd2a8;outline-offset:3px}
</style></head>
<body><main data-error-kind="${kind}">
<h1>${esc(title)}</h1><p>${esc(body)}</p>
<button id="quit" data-testid="desk-error-quit" autofocus>${esc(cat['desk.err.quit'])}</button>
</main>
<script>
const q = () => { try { window.sunscarDesktop.app.quit(); } catch { window.close(); } };
document.getElementById('quit').addEventListener('click', q);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') q(); });
// controller-only players: A or Menu quits
const poll = () => {
  try { for (const p of navigator.getGamepads()) if (p && (p.buttons[0]?.pressed || p.buttons[9]?.pressed)) return q(); } catch {}
  requestAnimationFrame(poll);
};
requestAnimationFrame(poll);
</script></body></html>`;
}
