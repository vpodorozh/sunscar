// Automated upload checklist (PHASE4 P4-A): portal-checklist.mjs <crazygames|poki> <dist dir> <zip>
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_ZIP_BYTES = 8 * 1024 * 1024;
export const SDK_HOSTS = { crazygames: 'sdk.crazygames.com', poki: 'game-cdn.poki.com' };
/** URL hosts allowed inside JS / CSS: XML namespaces and doc links in three.js error strings. Never requested. */
export const JS_HOSTS = ['www.w3.org', 'github.com', 'threejs.org', 'jcgt.org'];

export function checkHtml(html, portal) {
  const errors = [];
  const sdk = SDK_HOSTS[portal];
  let sdkSeen = false;
  for (const [, url] of html.matchAll(/\s(?:src|href)\s*=\s*["']([^"']*)["']/gi)) {
    if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) {
      if (url.startsWith(`https://${sdk}/`)) sdkSeen = true;
      else errors.push(`external URL in HTML: ${url}`);
    } else if (url.startsWith('/')) errors.push(`absolute path in HTML: ${url}`);
  }
  if (!sdkSeen) errors.push(`SDK script of ${sdk} missing`);
  if (/pages-only:/.test(html)) errors.push('pages-only block left in HTML');
  return errors;
}

export function checkCode(name, code) {
  const errors = [];
  for (const [url, host] of code.matchAll(/(?:https?|wss?):\/\/([a-zA-Z0-9.-]+)[^\s"'`)\\]*/g)) {
    if (!JS_HOSTS.includes(host)) errors.push(`URL in ${name}: ${url}`);
  }
  return errors;
}

const walk = (dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));

export function checkDist(portal, dir, zip) {
  if (!Object.hasOwn(SDK_HOSTS, portal)) return [`unknown portal: ${portal}`];
  if (!existsSync(join(dir, 'index.html'))) return [`no index.html in ${dir}`];
  const errors = checkHtml(readFileSync(join(dir, 'index.html'), 'utf8'), portal);
  for (const file of walk(dir)) {
    const name = relative(dir, file);
    if (/(^|\/)sw(-kill)?\.(js|json)$/.test(name)) errors.push(`service worker file: ${name}`);
    else if (/\.(js|css)$/.test(name)) errors.push(...checkCode(name, readFileSync(file, 'utf8')));
  }
  if (!zip || !existsSync(zip)) errors.push('zip missing');
  else if (statSync(zip).size > MAX_ZIP_BYTES) errors.push(`zip is ${statSync(zip).size} bytes, limit ${MAX_ZIP_BYTES}`);
  return errors;
}

function main() {
  const [portal, dir, zip] = process.argv.slice(2);
  const errors = checkDist(portal, dir ?? '', zip);
  if (errors.length) {
    console.error(`portal-checklist ${portal}: FAIL\n  ${errors.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`portal-checklist ${portal}: ok (zip ${(statSync(zip).size / 1024).toFixed(0)} KB)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
