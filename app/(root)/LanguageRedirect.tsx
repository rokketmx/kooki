"use client";

import { useEffect } from "react";
import { pickLocale } from "@/i18n/pick-locale";

export function LanguageRedirect() {
  useEffect(() => {
    window.location.replace(`/${pickLocale(navigator.languages)}`);
  }, []);
  return null;
}
