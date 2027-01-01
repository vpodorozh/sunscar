// `locale` slice (P4-E): the language override, and the portal SDK's locale as last reported (the SDK initialises
// after the UI is built, so it is remembered for the next load).
import { isLocale, type Locale } from '../../ui/i18n';
import { sharedSlice } from './define';

export interface LocaleData { pref: Locale | 'auto'; portal: Locale | null }

export function sanitizeLocale(v: unknown): LocaleData {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  return { pref: isLocale(o.pref) ? o.pref : 'auto', portal: isLocale(o.portal) ? o.portal : null };
}

export const localeSlice = sharedSlice<LocaleData>({
  key: 'locale', version: 1, defaults: () => ({ pref: 'auto', portal: null }), sanitize: sanitizeLocale,
});
