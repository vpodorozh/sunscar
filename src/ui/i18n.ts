// Localisation (P4-E). `t(id, params)` looks a message up in the active catalogue; numbers go through Intl.
// The locale is fixed for the lifetime of the page (the setting applies on reload), so modules may call t() while
// building their DOM — but never at module evaluation, which runs before initI18n(). Messages are plain text:
// render them with textContent / el(), and esc() any untrusted parameter that ends up in trusted markup.
import { de } from './locales/de';
import { en, type Catalog, type MsgId } from './locales/en';
import { es } from './locales/es';
import { fr } from './locales/fr';
import { ja } from './locales/ja';
import { pl } from './locales/pl';
import { pt } from './locales/pt';
import { tr } from './locales/tr';
import { uk } from './locales/uk';

export type { MsgId, Catalog } from './locales/en';

export const LOCALES = ['en', 'es', 'pt', 'de', 'fr', 'uk', 'pl', 'tr', 'ja'] as const;
export type Locale = (typeof LOCALES)[number];
export const CATALOGS: Record<Locale, Catalog> = { en, es, pt, de, fr, uk, pl, tr, ja };

/** Names for the settings control, each in its own language (never translated). */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English', es: 'Español', pt: 'Português (BR)', de: 'Deutsch', fr: 'Français', uk: 'Українська', pl: 'Polski', tr: 'Türkçe', ja: '日本語',
};
/** BCP 47 tag for `<html lang>` and Intl. */
const TAGS: Record<Locale, string> = {
  en: 'en', es: 'es', pt: 'pt-BR', de: 'de', fr: 'fr', uk: 'uk', pl: 'pl', tr: 'tr', ja: 'ja',
};

let current: Locale = 'en';

export function setLocale(l: Locale): void {
  current = l;
  if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = TAGS[l];
}
export const getLocale = (): Locale => current;

export const isLocale = (v: unknown): v is Locale => typeof v === 'string' && (LOCALES as readonly string[]).includes(v);

/** 'pt-PT' → 'pt', 'uk_UA' → 'uk', unknown → null. */
export function matchLocale(tag: unknown): Locale | null {
  if (typeof tag !== 'string') return null;
  const base = tag.toLowerCase().split(/[-_]/)[0]!;
  return isLocale(base) ? base : null;
}

/** Settings override → portal SDK → browser languages in order → English. */
export function resolveLocale(pref: string | null | undefined, portal: string | null | undefined, languages: readonly string[]): Locale {
  for (const tag of [pref, portal, ...languages]) {
    const l = matchLocale(tag);
    if (l) return l;
  }
  return 'en';
}

export function t(id: MsgId, params?: Readonly<Record<string, string | number>>): string {
  const msg = CATALOGS[current][id] ?? en[id];
  return params ? msg.replace(/\{(\w+)\}/g, (all, k: string) => (k in params ? String(params[k]) : all)) : msg;
}

/** Message for a data-driven id (`turret.pulse.name`), with the data's own English text for ids not catalogued yet. */
export function td(id: string, fallback: string): string {
  return Object.hasOwn(en, id) ? t(id as MsgId) : fallback;
}

/** Locale-correct capitals (Turkish dotted İ). */
export const upper = (s: string): string => s.toLocaleUpperCase(TAGS[current]);

const formats = new Map<string, Intl.NumberFormat>();
export function formatNumber(n: number, opts: Intl.NumberFormatOptions = {}): string {
  const key = `${current}|${JSON.stringify(opts)}`;
  let f = formats.get(key);
  if (!f) formats.set(key, (f = new Intl.NumberFormat(TAGS[current], opts)));
  return f.format(n);
}

/** Short month name in capitals; `month` is 1–12. */
export function monthName(month: number): string {
  const f = new Intl.DateTimeFormat(TAGS[current], { month: 'short', timeZone: 'UTC' });
  return upper(f.format(new Date(Date.UTC(2027, month - 1, 15))).replace(/\.$/, ''));
}
