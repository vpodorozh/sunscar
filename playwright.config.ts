import { defineConfig, devices } from '@playwright/test';

const launchOptions = { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };

/** Phone emulation on Chromium: same SwiftShader WebGL as desktop. */
const phone = (name: string, device: string) => ({
  name,
  testMatch: 'mobile.spec.ts',
  use: { ...devices[device], browserName: 'chromium' as const, defaultBrowserType: 'chromium' as const, launchOptions },
});

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      // every spec except mobile.spec.ts and portal*.spec.ts (matched against the absolute path, so anchor on the basename)
      testMatch: /(?:^|\/)(?!mobile|portal)[^/]*\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], launchOptions },
    },
    phone('iphone-15', 'iPhone 15'),
    phone('iphone-15-landscape', 'iPhone 15 landscape'),
    phone('pixel-7', 'Pixel 7'),
    phone('pixel-7-landscape', 'Pixel 7 landscape'),
  ],
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
