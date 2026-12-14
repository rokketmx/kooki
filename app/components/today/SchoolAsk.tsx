"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { parseDocs } from "@/lib/memory/schema";
import type { MemorySource } from "../memory/source";

// USER-FLOWS I1: someone who asked for help with kids and school, after a capture that brought no
// question of its own, is asked once for the school schedule. Not at all when kooki already has a
// weekly one. This browser remembers it was asked.
const ASKED_KEY = "kooki.school_asked";

function asked(): boolean {
  try {
    return localStorage.getItem(ASKED_KEY) !== null;
  } catch {
    // Without storage it would come back after every capture: better not to ask.
    return true;
  }
}

type Props = {
  source: Pick<MemorySource, "load">;
  // Either answer: focus goes to the capture box.
  onDone: () => void;
  // There was nothing to ask: something else may take the place.
  onSkip: () => void;
};

export function SchoolAsk({ source, onDone, onSkip }: Props) {
  const t = useTranslations("SchoolAsk");
  const headingId = useId();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (asked()) return onSkip();
    let live = true;
    source
      .load()
      .then((rows) => {
        if (!live) return;
        if ((parseDocs(rows).docs.calendar_context?.recurring.length ?? 0) > 0) return onSkip();
        localStorage.setItem(ASKED_KEY, "1");
        setOpen(true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [source, onSkip]);

  if (!open) return null;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-2xl border p-5">
      <h2 id={headingId} className="text-lg font-semibold">
        {t("question")}
      </h2>
      <p className="text-base">{t("example")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={onDone} className="rounded-xl bg-foreground px-5 py-3 text-lg text-background">
          {t("yes")}
        </button>
        <button type="button" onClick={onDone} className="min-h-11 py-2 text-lg underline">
          {t("notNow")}
        </button>
      </div>
    </section>
  );
}
