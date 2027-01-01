// Portal build modes (PHASE4 P4-A): `vite build --mode crazygames|poki` writes dist-<portal>, defines VITE_PORTAL,
// adds the portal's SDK script and drops `<!-- pages-only:start/end -->` blocks. ST-0 (STEAM.md §2.2) adds
// `--mode steam`: dist-steam, VITE_PORTAL=steam, pages-only blocks dropped, no SDK script (the Electron preload
// provides `window.sunscarDesktop`). Other modes are untouched.
import type { Plugin } from 'vite';

export const PORTAL_SDK = {
  crazygames: 'https://sdk.crazygames.com/crazygames-sdk-v3.js',
  poki: 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js',
} as const;

export type PortalId = keyof typeof PORTAL_SDK;

export const isPortalId = (mode: string): mode is PortalId => Object.hasOwn(PORTAL_SDK, mode);

export function stripPagesOnly(html: string): string {
  // the start marker may carry a note (`<!-- pages-only:start (why) -->`); the end marker is bare
  return html.replace(/[ \t]*<!--\s*pages-only:start\b[^>]*?-->[\s\S]*?<!--\s*pages-only:end\s*-->\n?/g, '');
}

/** Desktop (Steam) build mode; see docs/tech/STEAM.md. */
export const STEAM_MODE = 'steam';

function steamPlugin(): Plugin {
  return {
    name: 'sunscar-portal-steam',
    config: () => ({
      build: { outDir: 'dist-steam' },
      define: { 'import.meta.env.VITE_PORTAL': JSON.stringify(STEAM_MODE) },
    }),
    transformIndexHtml: { order: 'pre', handler: (html) => stripPagesOnly(html) },
  };
}

export function portalPlugin(mode: string): Plugin | null {
  if (mode === STEAM_MODE) return steamPlugin();
  if (!isPortalId(mode)) return null;
  return {
    name: `sunscar-portal-${mode}`,
    config: () => ({
      build: { outDir: `dist-${mode}` },
      define: { 'import.meta.env.VITE_PORTAL': JSON.stringify(mode) },
    }),
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => ({
        html: stripPagesOnly(html),
        tags: [{ tag: 'script', attrs: { src: PORTAL_SDK[mode] }, injectTo: 'head' }],
      }),
    },
  };
}
