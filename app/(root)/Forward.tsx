"use client";

import { useEffect } from "react";
import { pickLocale } from "@/i18n/pick-locale";
import { routing } from "@/i18n/routing";
import { LOCALE_KEY, SHARED_KEY, sharedText } from "@/lib/shared-text";

// Entry points of the installed app (manifest): /start opens the capture screen in the person's language
// (with ?capture=1 from the shortcut, ?from=push from the daily card); /share keeps the shared text for
// the capture box first. Static pages: the browser does the work, no server compute.
export function Forward({ share = false }: { share?: boolean }) {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const stored = localStorage.getItem(LOCALE_KEY);
    const locale = (routing.locales as readonly string[]).includes(stored ?? "") ? stored : pickLocale(navigator.languages);
    if (share) {
      const text = sharedText(params);
      if (text) sessionStorage.setItem(SHARED_KEY, text);
      window.location.replace(`/${locale}/app`);
      return;
    }
    const next = new URLSearchParams();
    for (const name of ["capture", "from"]) {
      const value = params.get(name);
      if (value) next.set(name, value);
    }
    const query = next.toString();
    window.location.replace(`/${locale}/app${query ? `?${query}` : ""}`);
  }, [share]);
  return null;
}
