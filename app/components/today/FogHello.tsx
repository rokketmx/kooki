"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { CompanionSays } from "../Companion";

// In fog mode the companion is a quiet presence (USER-FLOWS I8): one sentence, the first time kooki is open
// in fog that day, with no question and nothing asked back. This browser only remembers the day it was
// said; nothing about it is stored anywhere else or counted. Mount it once fog is known to be on, in the
// browser: it reads localStorage as it starts.
const KEY = "kooki.fogHello";

function said(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function FogHello() {
  const t = useTranslations("Companion");
  const [today] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [first] = useState(() => said() !== today);

  useEffect(() => {
    if (!first) return;
    try {
      localStorage.setItem(KEY, today);
    } catch {
      // Private mode: it may be said again on the next open, which does no harm.
    }
  }, [first, today]);

  if (!first) return null;
  return <CompanionSays mood="fog">{t("fog")}</CompanionSays>;
}
