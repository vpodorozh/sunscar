// Regenerates the SUNSCAR icon set from one procedural mark (a striped dusk sun sinking behind a dune ridge and the
// fortress, in the game palette): assets/icon.svg, public/favicon.svg and the PNGs in public/ (rendered with
// Playwright's Chromium). Run: `npm run icons`.
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** rx: tile corner radius (0 = full bleed); scale: art scale around the centre (maskable safe zone). */
function svg({ rx, scale }) {
  const k = scale;
  const t = (256 * (1 - k)).toFixed(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <!-- SUNSCAR mark: a striped dusk sun sinking behind a dune ridge and the fortress. Game palette (DESIGN §12). -->
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1b2a4a"/>
      <stop offset="0.5" stop-color="#6b3442"/>
      <stop offset="0.78" stop-color="#e0804a"/>
    </linearGradient>
    <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff1c9"/>
      <stop offset="0.45" stop-color="#ffb057"/>
      <stop offset="1" stop-color="#ff6a00"/>
    </linearGradient>
    <mask id="cuts">
      <rect width="512" height="512" fill="#fff"/>
      <rect x="0" y="252" width="512" height="9" fill="#000"/>
      <rect x="0" y="279" width="512" height="13" fill="#000"/>
      <rect x="0" y="309" width="512" height="17" fill="#000"/>
      <rect x="0" y="343" width="512" height="21" fill="#000"/>
    </mask>
    <clipPath id="tile"><rect width="512" height="512" rx="@RX@"/></clipPath>
  </defs>
  <g clip-path="url(#tile)">
    <rect width="512" height="512" fill="url(#sky)"/>
    <g transform="@ART@">
      <circle cx="256" cy="236" r="156" fill="url(#sun)" mask="url(#cuts)"/>
      <path d="M0 372 C 90 330 160 334 232 352 S 400 336 512 304 V 512 H 0 Z" fill="#5a3222"/>
      <path d="M0 404 C 70 390 120 392 168 398 L 168 356 L 184 356 L 184 344 L 200 344 L 200 356 L 212 356 L 212 310 L 228 310 L 228 296 L 244 296 L 244 310 L 268 310 L 268 296 L 284 296 L 284 310 L 300 310 L 300 356 L 312 356 L 312 344 L 328 344 L 328 356 L 344 356 L 344 398 C 400 392 450 384 512 372 V 512 H 0 Z" fill="#150f0b"/>
      <rect x="290" y="318" width="74" height="12" rx="4" transform="rotate(-24 290 324)" fill="#150f0b"/>
      <rect x="248" y="330" width="16" height="22" rx="2" fill="#ff8a1f"/>
    </g>
  </g>
</svg>`.replace('@RX@', String(rx)).replace('@ART@', `translate(${t} ${t}) scale(${k})`);
}

const rounded = svg({ rx: 96, scale: 1 });
writeFileSync(resolve(root, 'assets/icon.svg'), rounded);
writeFileSync(resolve(root, 'public/favicon.svg'), rounded);

const pngs = [
  ['public/icon-192.png', 192, rounded],
  ['public/icon-512.png', 512, rounded],
  // iOS rounds the corners itself; maskable: full bleed (the sun and fortress already sit inside the 80 % safe circle)
  ['public/apple-touch-icon.png', 180, svg({ rx: 0, scale: 1 })],
  ['public/icon-maskable-512.png', 512, svg({ rx: 0, scale: 1 })],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [out, size, src] of pngs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${src.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: resolve(root, out), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  console.log(`${out} ${size}x${size}`);
}
await browser.close();
