import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4173);

const launchOptions = { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };

/** Phone emulation on Chromium: same SwiftShader WebGL as desktop. */
const phone = (name: string, device: string) => ({
  name,
  // mobile.spec + the Fortress Works sheet (mobile-fortress) + the MAPS2 maps (maps2.spec runs on phones too, 1.1.0)
  // + CAMPAIGN: mobile-campaign (package B) and the reward maps (maps3-c / maps3-d, packages C / D)
  testMatch: /(?:^|\/)(?:mobile(?:-fortress|-campaign)?|maps2|maps3-[cd]|toasts|guide)\.spec\.ts$/,
  use: { ...devices[device], browserName: 'chromium' as const, defaultBrowserType: 'chromium' as const, launchOptions },
});

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      // every spec except mobile.spec.ts, portal*.spec.ts, steam-*.spec.ts and desktop-*.spec.ts (matched against the
      // absolute path, so anchor on the basename)
      testMatch: /(?:^|\/)(?!mobile|portal|steam-|desktop-)[^/]*\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], launchOptions },
    },
    {
      // portal iframe sizes; tests tagged @shots write docs/screenshots and run only with SHOTS=1
      name: 'portal-sizes',
      testMatch: 'portal.spec.ts',
      grepInvert: process.env.SHOTS ? undefined : /@shots/,
      use: { ...devices['Desktop Chrome'], launchOptions },
    },
    {
      // P4-C cross-engine spot check: the Chromium-recorded replay fixture must verify in JavaScriptCore too (no
      // SwiftShader args: those are Chromium flags). Runs at integration (`npx playwright install webkit` if missing).
      name: 'webkit',
      testMatch: 'p4-c-replay.spec.ts',
      use: { ...devices['Desktop Safari'] },
    },
    {
      // Steam Deck layout and controller paths (STEAM.md §8): Chromium at the Deck's 1280×800, boot with `?deck`
      name: 'deck',
      testMatch: /(?:^|\/)steam-[^/]*\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, launchOptions },
    },
    {
      // Electron shell through Playwright's _electron (STEAM.md §8); specs build dist-steam + desktop/out themselves
      name: 'desktop',
      testMatch: /(?:^|\/)desktop-[^/]*\.spec\.ts$/,
    },
    phone('iphone-15', 'iPhone 15'),
    phone('iphone-15-landscape', 'iPhone 15 landscape'),
    phone('pixel-7', 'Pixel 7'),
    phone('pixel-7-landscape', 'Pixel 7 landscape'),
  ],
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
