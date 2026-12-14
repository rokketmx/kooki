import { defineRouting } from "next-intl/routing";

// English is the default (judges); Spanish for the people kooki is built for.
export const routing = defineRouting({
  locales: ["en", "es"],
  defaultLocale: "en",
  localePrefix: "always",
});

// Each language in its own words, so whoever is in the wrong one can find theirs. Not in messages/.
export const LOCALE_NAMES: Record<(typeof routing.locales)[number], string> = { en: "English", es: "Español" };
