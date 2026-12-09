import { defineRouting } from "next-intl/routing";

// English is the default (judges); Spanish for the people kooki is built for.
export const routing = defineRouting({
  locales: ["en", "es"],
  defaultLocale: "en",
  localePrefix: "always",
});
