"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { Switch } from "../Switch";

// Calories, off unless the person turns them on (SPEC F3): only a rough estimate next to each new meal,
// never a goal. It changes at once, apart from the form's "Save changes".
export function CaloriesSetting({ initial }: { initial: boolean }) {
  const t = useTranslations("Settings.calories");
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  async function toggle() {
    if (state === "busy") return;
    setState("busy");
    const response = await fetch("/api/memory/profile_rules", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nutrition_mode: on ? "meals" : "calories" }),
    }).catch(() => null);
    if (response?.status === 401) router.replace("/login");
    else if (!response?.ok) return setState("failed");
    else setOn(!on);
    setState("idle");
  }

  return (
    <section aria-labelledby="calories" className="flex flex-col gap-3 border-t pt-6">
      <h2 id="calories" className="text-xl font-semibold">
        {t("title")}
      </h2>
      <Switch
        on={on}
        busy={state === "busy"}
        label={t("label")}
        hint={t(on ? "on" : "off")}
        failed={state === "failed" ? t("failed") : null}
        onToggle={() => void toggle()}
      />
    </section>
  );
}
