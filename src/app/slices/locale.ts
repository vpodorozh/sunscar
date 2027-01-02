// `locale` slice (P4-E): the language choice (English until the player picks another or AUTO), and the portal SDK's locale as last reported (the SDK initialises
// after the UI is built, so it is remembered for the next load).
import { isLocale, type Locale } from '../../ui/i18n';
import { sharedSlice } from './define';

export interface LocaleData { pref: Locale | 'auto'; portal: Locale | null }

export function sanitizeLocale(v: unknown): LocaleData {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  return { pref: isLocale(o.pref) ? o.pref : o.pref === 'auto' ? 'auto' : 'en', portal: isLocale(o.portal) ? o.portal : null };
}

export const localeSlice = sharedSlice<LocaleData>({
  key: 'locale', version: 2, defaults: () => ({ pref: 'en', portal: null }), sanitize: sanitizeLocale,
  // v1 wrote 'auto' as its default, so it does not show a choice: English until the player picks (review S4)
  migrate: (old) => {
    const d = sanitizeLocale(old);
    return d.pref === 'auto' ? { ...d, pref: 'en' } : d;
  },
});
