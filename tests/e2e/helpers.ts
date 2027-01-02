// Shared e2e helpers (PHASE1 P1-0). Every spec boots through boot(), which always adds `&mute&nofx&test`
// (`test` installs the window.__game write methods, OVERVIEW C-8).
import { expect, type Page } from '@playwright/test';

/** Build the boot URL: `/?<query>&mute&nofx&test`. `query` may start with '?' or not, and may be empty. */
export function bootUrl(query = ''): string {
  const q = query.replace(/^[?&]+/, '');
  return `/?${q ? `${q}&` : ''}mute&nofx&test`;
}

/** Seed a fresh profile that chose LANGUAGE → AUTO (English is the default since release review #1). */
export async function chooseAutoLanguage(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const key = 'sunscar.profile.v1';
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify({ v: 1, slices: { locale: { v: 2, d: { pref: 'auto', portal: null } } } }));
    }
  });
}

/** Navigate, wait for `__game.ready`, and collect console errors / page errors into the returned array. */
export async function boot(page: Page, query = ''): Promise<string[]> {
  const errs: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(bootUrl(query));
  await waitReady(page);
  return errs;
}

export async function waitReady(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__game?.ready === true), { timeout: 10_000 }).toBe(true);
}
