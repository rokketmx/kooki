"use client";

import { useLocale } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { LOCALE_NAMES, routing } from "@/i18n/routing";
import { languageChanging } from "./carried";

// The same page in the other language, with what the person was writing (carried.ts). Dictation listens in the language of the screen, and AppInstall
// remembers the choice for the next visit.
export function LanguageSwitch() {
  const current = useLocale();
  const pathname = usePathname();
  return routing.locales
    .filter((locale) => locale !== current)
    .map((locale) => (
      <Link
        key={locale}
        href={pathname}
        locale={locale}
        lang={locale}
        hrefLang={locale}
        onNavigate={languageChanging}
        className="inline-block min-h-11 py-3 underline"
      >
        {LOCALE_NAMES[locale]}
      </Link>
    ));
}
