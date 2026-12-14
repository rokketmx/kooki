"use client";

import { useEffect } from "react";
import { pickLocale } from "@/i18n/pick-locale";
import { LOCALE_KEY } from "@/lib/shared-text";

export function LanguageRedirect() {
  useEffect(() => {
    window.location.replace(`/${pickLocale([localStorage.getItem(LOCALE_KEY) ?? "", ...navigator.languages])}`);
  }, []);
  return null;
}
