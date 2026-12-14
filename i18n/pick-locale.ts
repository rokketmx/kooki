import { routing } from "./routing";

type Locale = (typeof routing.locales)[number];

// First of the preferred languages that kooki speaks ("es-MX" → "es"), else the default. The language
// last used here (LOCALE_KEY), when there is one, goes before the browser's.
export function pickLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split("-")[0];
    const match = routing.locales.find((locale) => locale === base);
    if (match) return match;
  }
  return routing.defaultLocale;
}
