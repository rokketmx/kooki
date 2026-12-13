"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { parseDocs } from "@/lib/memory/schema";
import type { MemorySource } from "../memory/source";

// Fog mode (USER-FLOWS I8): one switch on the main screen. On, the day card shows only the minimum, kooki
// brings up no questions but "did you eat?", proposes one small care task at most, and learns nothing.
// kooki also turns it on when the person says they're drained.
type Props = { source: Pick<MemorySource, "load" | "setLowEnergy">; onChanged: () => void };

export function FogToggle({ source, onChanged }: Props) {
  const t = useTranslations("Fog");
  const hintId = useId();
  const [on, setOn] = useState<boolean | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  useEffect(() => {
    let live = true;
    source
      .load()
      .then((rows) => {
        if (live) setOn(parseDocs(rows).docs.profile_rules?.low_energy ?? false);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [source]);

  // Until the profile is read there's nothing to switch.
  if (on === null) return null;

  async function toggle() {
    if (state === "busy" || on === null) return;
    setState("busy");
    const outcome = await source.setLowEnergy(!on);
    if (outcome !== "ok") return setState("failed");
    setOn(!on);
    setState("idle");
    onChanged();
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-describedby={hintId}
        aria-busy={state === "busy"}
        onClick={() => void toggle()}
        className="flex min-h-11 items-center gap-3 self-start py-2 text-lg"
      >
        <span aria-hidden="true" className={`flex h-7 w-12 items-center rounded-full border-2 p-0.5 ${on ? "justify-end bg-foreground" : "justify-start"}`}>
          <span className={`h-5 w-5 rounded-full ${on ? "bg-background" : "bg-foreground"}`} />
        </span>
        {t("label")}
      </button>
      {/* Live, so turning it on or off is announced. */}
      <p id={hintId} aria-live="polite" className="text-base">
        {t(on ? "on" : "off")}
      </p>
      <p role="status" aria-live="polite" className="text-base">
        {state === "failed" ? t("failed") : null}
      </p>
    </div>
  );
}
