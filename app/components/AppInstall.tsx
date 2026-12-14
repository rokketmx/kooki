"use client";

import { useLocale } from "next-intl";
import { useEffect } from "react";
import { LOCALE_KEY } from "@/lib/shared-text";
import { listenForInstall } from "./install/install";

// Makes kooki installable and able to open offline (public/sw.js), and remembers the language in use
// so the installed app's entry points (/start, /share) open in it. It also keeps the browser's offer to
// install for the buttons that use it (install/InstallApp.tsx).
export function AppInstall() {
  const locale = useLocale();
  useEffect(() => {
    localStorage.setItem(LOCALE_KEY, locale);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, [locale]);
  useEffect(listenForInstall, []);
  return null;
}
