import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vite';
import { portalPlugin } from './scripts/vite-portal';
import { swPrecache } from './scripts/vite-sw';

function buildId(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return new Date().toISOString();
  }
}

export default defineConfig(({ mode }) => ({
  base: './',
  define: { __BUILD_ID__: JSON.stringify(buildId()) },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, modulePreload: { polyfill: false } },
  server: { port: 5173 },
  preview: { port: 4173 },
  plugins: [portalPlugin(mode), swPrecache()],
}));
