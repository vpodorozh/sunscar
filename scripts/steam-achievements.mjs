// Feats → Steam achievements (docs/tech/STEAM.md §2.4). Reads FEATS (src/sim/data/feats.ts) and the API-name mapping
// (src/app/portal/steam.ts), writes steam/achievements.json and one pair of icons per feat (41 × 2) (256×256 JPG) to
// steam/store/achievements/. Valve has no bulk import: the owner types the rows into Steamworks from that file.
//
//   npm run steam:achievements                 # table + icons
//   npm run steam:achievements -- --no-icons   # table only (no browser needed)
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ICONS = join(ROOT, 'steam/store/achievements');

const bundle = await build({
  stdin: {
    contents: `export { FEATS } from './src/sim/data/feats';
      export { achievementApiName } from './src/app/portal/steam';
      export { TURRET_ICON, ENEMY_ICON, GLYPH } from './src/ui/icons';`,
    resolveDir: ROOT,
    loader: 'ts',
  },
  bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent',
});
const { FEATS, achievementApiName, TURRET_ICON, ENEMY_ICON, GLYPH } =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const rows = FEATS.map((f) => {
  const apiName = achievementApiName(f.id);
  return {
    apiName,
    featId: f.id,
    name: f.name,
    description: f.desc,
    hidden: false,
    tier: f.tier,
    iconAchieved: `${apiName}.jpg`,
    iconLocked: `${apiName}_locked.jpg`,
  };
});
writeFileSync(join(ROOT, 'steam/achievements.json'), `${JSON.stringify(rows, null, 2)}\n`);
console.log(`steam/achievements.json: ${rows.length} achievements`);

if (!process.argv.includes('--no-icons')) {
  const { chromium } = await import('@playwright/test');
  // feat id → [glyph, short mark]
  const T = TURRET_ICON, E = ENEMY_ICON, G = GLYPH;
  const ART = {
    untouched: [G.solite, '20'], lastcore: [G.solite, '1'], combo40: [G.overcharge, '×40'], combo80: [G.overcharge, '×80'],
    onesurface: [E.leviathan, '1'], bosscannon: [G.cannon, 'BOSS'], cannon5: [G.cannon, '×5'], orbital12: [G.orbital, '×12'],
    siegewin: [T.pulse, '20'], flawless: [G.solite, '0 LEAK'], scorched: [G.storm, 'MAX'], endless25: [E.leviathan, '25'],
    mono: [T.lance, 'ONE'], nocannon: [G.cannon, 'OFF'], noorbital: [G.orbital, 'OFF'], nosell: [T.mortar, 'KEEP'],
    allearly: [G.play, 'EARLY'], minimal: [T.flak, '≤6'], hoard: [G.solite, '2000'], mutated: [E.crawler, '+1'],
    mutated3: [E.crawler, '+3'], glass: [G.solite, '5'], loadout: [T.stasis, '3'], firstrun: [G.play, '1'],
    runs10: [G.play, '10'], runs50: [G.play, '50'], wins10: [T.arc, '10'], kills1k: [E.scuttler, '1K'],
    kills10k: [E.raider, '10K'], days7: [G.storm, '7D'], streak3: [G.overcharge, '3D'], alltypes: [T.arc, 'ALL'],
    allbranches: [T.pulse, 'A·B'], cannon3: [G.cannon, 'L3'], daily: [G.orbital, 'DAY'],
    // CAMPAIGN §1.4
    campaign: [G.cannon, '9/9'], campside: [T.flak, 'SIDE'], campstars15: [G.solite, '★15'], campstars30: [G.solite, '★30'],
    lastwall3: [G.cannon, '★★★'], newground: [G.storm, '+3'],
  };
  const TIER = { 1: '#d98a4e', 2: '#cfd9e4', 3: '#ffc53d' };
  const html = (row, locked) => {
    const [glyph, mark] = ART[row.featId] ?? [G.solite, '★'];
    const c = locked ? '#6d655e' : TIER[row.tier];
    const pips = Array.from({ length: 3 }, (_, i) =>
      `<i style="width:14px;height:14px;transform:rotate(45deg);background:${i < row.tier ? c : '#3a2c22'}"></i>`).join('');
    return `<body style="margin:0;width:256px;height:256px;display:flex;flex-direction:column;align-items:center;
        justify-content:center;gap:10px;background:radial-gradient(circle at 50% 35%,${locked ? '#26221f' : '#5a2c18'},#140c08 75%);
        box-sizing:border-box;border:8px solid ${c};color:${c};font:900 44px/1 ui-sans-serif,system-ui,Arial,sans-serif">
      <div style="width:112px;height:112px">${glyph.replace('<svg ', '<svg width="112" height="112" ')}</div>
      <div>${mark}</div>
      <div style="display:flex;gap:12px">${pips}</div>
    </body>`;
  };
  mkdirSync(ICONS, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 256, height: 256 } });
  for (const row of rows) {
    if (!ART[row.featId]) console.warn(`  no art for feat "${row.featId}" (add it to ART)`);
    for (const locked of [false, true]) {
      await page.setContent(html(row, locked));
      // the glyphs use their own red accents; grey them out in the locked variant
      if (locked) await page.addStyleTag({ content: 'body > div:first-child { filter: grayscale(1) brightness(.75); }' });
      await page.screenshot({ path: join(ICONS, locked ? row.iconLocked : row.iconAchieved), type: 'jpeg', quality: 90 });
    }
  }
  await browser.close();
  console.log(`steam/store/achievements: ${rows.length * 2} icons`);
}
