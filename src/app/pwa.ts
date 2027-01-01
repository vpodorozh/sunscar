// Offline PWA (roadmap 4.2, PHASE4 P4-B). Pure rules (unit-tested, also imported by the build plugin in Node) plus
// the page-side service-worker controller. No DOM access at module evaluation.
//
// Update safety: the worker (public/sw.js) never skips waiting on its own. A waiting worker of the SAME build as the
// running page (the page already came from the network, navigations are network-first) is activated silently with no
// reload; a different build is offered as UPDATE READY on the start screen only, and only the tab that tapped it
// reloads, once, on `controllerchange`.

// ── precache list and version (used by scripts/vite-sw.ts at build time) ──

/** Files of dist/ (POSIX paths relative to dist/) that are never precached. */
export function excludedFromPrecache(file: string): boolean {
  if (file.split('/').some((p) => p.startsWith('.'))) return true; // .nojekyll, dotfiles
  if (/^sw[^/]*\.(js|json)$/.test(file)) return true; // the worker itself and the kill switch
  if (file === 'og.png' || file.startsWith('screenshots/') || file.startsWith('media/')) return true; // share media
  if (file.endsWith('.map')) return true;
  return false;
}

/** Sorted, relative (`./…`, never a leading '/') precache URLs for the given dist files. */
export function precacheList(files: readonly string[]): string[] {
  return files
    .map((f) => f.replace(/\\/g, '/').replace(/^\.\//, ''))
    .filter((f) => f !== '' && !excludedFromPrecache(f))
    .sort()
    .map((f) => `./${f}`);
}

/** 32-bit FNV-1a over UTF-16 code units, 8 hex chars. */
export function fnv1aHex(str: string, seed = 0x811c9dc5): string {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Cache-name-safe build id (git sha or an ISO timestamp fallback). */
export function safeBuildId(buildId: string): string {
  return buildId.replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 40) || 'dev';
}

/**
 * Worker version: build id + hash of the precache list and the listed files' contents, so the worker's bytes (and
 * therefore the browser's update check) change with every changed build. `contents[i]` belongs to `list[i]`.
 */
export function swVersion(buildId: string, list: readonly string[], contents: readonly string[] = []): string {
  let h = fnv1aHex(list.join('\n'));
  for (const c of contents) h = fnv1aHex(c, parseInt(h, 16));
  return `${safeBuildId(buildId)}-${h}`;
}

// ── registration and update rules ──

export interface RegisterEnv {
  portal: string;
  protocol: string;
  hostname: string;
  search: string;
  hasServiceWorker: boolean;
}

/** Pages build only: own hosting (`portal 'none'`) over https, or localhost with `?sw=1` (keeps other e2e worker-free). */
export function shouldRegister(env: RegisterEnv): boolean {
  if (!env.hasServiceWorker || env.portal !== 'none') return false;
  if (env.protocol === 'https:') return true;
  const local = env.hostname === 'localhost' || env.hostname === '127.0.0.1' || env.hostname === '[::1]';
  return local && new URLSearchParams(env.search).get('sw') === '1';
}

/** A waiting worker of the running build activates silently (no reload); any other build is offered to the player. */
export function updateAction(waitingBuild: string | null, runningBuild: string): 'silent' | 'prompt' {
  return waitingBuild !== null && safeBuildId(waitingBuild) === safeBuildId(runningBuild) ? 'silent' : 'prompt';
}

/** The update chip shows only on the start screen (phase 'menu'), never during a run. */
export function updateChipVisible(ready: boolean, phase: string): boolean {
  return ready && phase === 'menu';
}

export interface InstallEnv {
  sessions: number;
  dismissed: boolean;
  /** `portal.capabilities.installHint`. */
  capability: boolean;
  /** `display-mode: standalone` or iOS `navigator.standalone`. */
  standalone: boolean;
  /** A stashed `beforeinstallprompt` event exists. */
  canPrompt: boolean;
  ios: boolean;
  phase: string;
}

/** Install hint from the second session, start screen only: 'prompt' (native dialog), 'ios' (Share → Add) or none. */
export function installHint(env: InstallEnv): 'prompt' | 'ios' | null {
  if (!env.capability || env.standalone || env.dismissed || env.sessions < 2 || env.phase !== 'menu') return null;
  if (env.canPrompt) return 'prompt';
  if (env.ios) return 'ios';
  return null;
}

/** iPhone / iPod / iPad (iPadOS reports a Mac UA with touch points). */
export function isIos(ua: string, platform: string, maxTouchPoints: number): boolean {
  return /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
}

// ── page-side controller ──

export interface WorkerInfo { version: string; build: string }

/** Ask a worker for its version over a MessageChannel; null if it does not answer in time. */
export function askVersion(worker: ServiceWorker, timeoutMs = 3000): Promise<WorkerInfo | null> {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    const timer = setTimeout(() => { ch.port1.close(); resolve(null); }, timeoutMs);
    ch.port1.onmessage = (e: MessageEvent) => {
      clearTimeout(timer);
      ch.port1.close();
      const d = e.data as Partial<WorkerInfo> | null;
      const ok = (v: unknown): v is string => typeof v === 'string' && v.length <= 128; // bounded: only compared, never rendered
      resolve(d && ok(d.version) && ok(d.build) ? { version: d.version, build: d.build } : null);
    };
    worker.postMessage({ type: 'version' }, [ch.port2]);
  });
}

export interface PwaControllerOptions {
  container: ServiceWorkerContainer;
  runningBuild: string;
  /** Called when a different build is waiting (true) or no longer waiting (false). */
  onUpdateReady(ready: boolean): void;
  reload(): void;
  /** Kill switch read before registering (`./sw-kill.json`, uncached). Resolves false when unreachable. */
  killed?(): Promise<boolean>;
  /** Cache storage to clear on a kill (only `sunscar-*`). */
  caches?: CacheStorage;
}

/** `{"kill":true}` at `url`, fetched uncached; anything else (including offline) is false. */
export async function fetchKill(url = './sw-kill.json'): Promise<boolean> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return false;
    const body = (await res.json()) as { kill?: unknown } | null;
    return body?.kill === true;
  } catch {
    return false;
  }
}

export class PwaController {
  registration: ServiceWorkerRegistration | null = null;
  private waiting: ServiceWorker | null = null;
  private reloading = false;

  constructor(private readonly o: PwaControllerOptions) {}

  async register(url = './sw.js'): Promise<void> {
    const { container } = this.o;
    if (await this.o.killed?.()) { await this.retire(); return; }
    container.addEventListener('controllerchange', () => {
      // only the tab that asked for the update reloads itself, once
      if (!this.reloading) return;
      this.reloading = false;
      this.o.reload();
    });
    const reg = await container.register(url, { updateViaCache: 'none' });
    this.registration = reg;
    reg.addEventListener('updatefound', () => this.track(reg.installing));
    if (reg.installing) this.track(reg.installing);
    if (reg.waiting) void this.consider(reg.waiting);
    void this.check();
  }

  /** Kill switch from the page side: unregister, delete `sunscar-*` caches, never register again this load. */
  async retire(): Promise<void> {
    try {
      const reg = await this.o.container.getRegistration();
      await reg?.unregister();
      const cs = this.o.caches;
      if (cs) for (const k of await cs.keys()) if (k.startsWith('sunscar-')) await cs.delete(k);
    } catch { /* nothing registered or storage unavailable */ }
  }

  /** `registration.update()`; failures (offline) are ignored. */
  async check(): Promise<void> {
    try { await this.registration?.update(); } catch { /* offline or server error: keep the current worker */ }
  }

  /** Player tapped UPDATE READY: activate the waiting worker; the page reloads on controllerchange. */
  apply(): boolean {
    const w = this.waiting ?? this.registration?.waiting ?? null;
    if (!w) return false;
    this.reloading = true;
    w.postMessage({ type: 'skipWaiting' });
    return true;
  }

  private track(w: ServiceWorker | null): void {
    if (!w) return;
    w.addEventListener('statechange', () => {
      // with no controller this is the first install: it activates on its own, nothing to offer
      if (w.state === 'installed' && this.o.container.controller) void this.consider(w);
      if (w.state === 'redundant' && this.waiting === w) { this.waiting = null; this.o.onUpdateReady(false); }
    });
  }

  private async consider(w: ServiceWorker): Promise<void> {
    const info = await askVersion(w);
    if (updateAction(info?.build ?? null, this.o.runningBuild) === 'silent') {
      w.postMessage({ type: 'skipWaiting' }); // same build as this page: swap workers, no reload
      return;
    }
    this.waiting = w;
    this.o.onUpdateReady(true);
  }
}
