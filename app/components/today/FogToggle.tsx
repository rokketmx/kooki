"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { parseDocs } from "@/lib/memory/schema";
import type { MemorySource } from "../memory/source";
import { Switch } from "../Switch";

// Fog mode (USER-FLOWS I8): one switch on the main screen. On, the day card shows only the minimum, kooki
// brings up no questions but "did you eat?", proposes one small care task at most, and learns nothing.
// kooki also turns it on when the person says they're drained.
type Props = {
  source: Pick<MemorySource, "load" | "setLowEnergy">;
  onChanged: () => void;
  // Whether it's on, once it's read and after each change.
  onRead?: (on: boolean) => void;
};

export function FogToggle({ source, onChanged, onRead }: Props) {
  const t = useTranslations("Fog");
  const [on, setOn] = useState<boolean | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  useEffect(() => {
    let live = true;
    source
      .load()
      .then((rows) => {
        if (!live) return;
        const read = parseDocs(rows).docs.profile_rules?.low_energy ?? false;
        setOn(read);
        onRead?.(read);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [source, onRead]);

  // Until the profile is read there's nothing to switch.
  if (on === null) return null;

  async function toggle() {
    if (state === "busy" || on === null) return;
    setState("busy");
    const outcome = await source.setLowEnergy(!on);
    if (outcome !== "ok") return setState("failed");
    setOn(!on);
    onRead?.(!on);
    setState("idle");
    onChanged();
  }

  return (
    <Switch
      on={on}
      busy={state === "busy"}
      label={t("label")}
      hint={t(on ? "on" : "off")}
      failed={state === "failed" ? t("failed") : null}
      onToggle={() => void toggle()}
    />
  );
}
