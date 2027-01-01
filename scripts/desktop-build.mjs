// Bundle the Electron main process and preload (ST-0, docs/tech/STEAM.md §2.1) into desktop/out/{main,preload}.cjs.
// CommonJS output, so the package's "type": "module" does not apply to Electron's main process. `electron` and the
// FFI binding stay external (the binding loads native code at runtime; a missing one falls back to no Steam).
import { build } from 'esbuild';

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  sourcemap: false,
  logLevel: 'info',
  external: ['electron', 'steamworks-ffi-node', 'koffi'],
  define: { 'process.env.NODE_ENV': '"production"' },
};

await build({ ...common, entryPoints: ['desktop/main.ts'], outfile: 'desktop/out/main.cjs' });
// sandboxed preload: may require only 'electron' (and a few Node built-ins); everything else is bundled in
await build({ ...common, entryPoints: ['desktop/preload.ts'], outfile: 'desktop/out/preload.cjs' });
