import { routing } from "./routing";

type Locale = (typeof routing.locales)[number];

// First of the browser's preferred languages that kooki speaks ("es-MX" → "es"), else the default.
export function pickLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split("-")[0];
    const match = routing.locales.find((locale) => locale === base);
    if (match) return match;
  }
  return routing.defaultLocale;
}
