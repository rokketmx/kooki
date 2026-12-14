"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { currentSubscription, pushSupport, stillOn, turnOff, turnOn, type PushSupport } from "./push";

type State = { status: "loading" } | { status: "ready"; support: PushSupport; on: boolean };

async function firstState(): Promise<State> {
  const support = pushSupport();
  if (support !== "ready") return { status: "ready", support, on: false };
  const subscription = await currentSubscription().catch(() => null);
  return { status: "ready", support, on: subscription !== null };
}

// Settings → the daily card by notification (USER-FLOWS F, E4): on or off with one tap, for this device.
export function DailyPushSetting() {
  const t = useTranslations("Push");
  const locale = useLocale();
  const [state, setState] = useState<State>({ status: "loading" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const checking = useRef<Promise<void>>(Promise.resolve());

  // What the browser knows shows at once; then the server says whether it has this device, and keeps this
  // language for it.
  useEffect(() => {
    let left = false;
    checking.current = firstState().then(async (first) => {
      if (left) return;
      setState(first);
      if (first.status !== "ready" || !first.on || (await stillOn(locale)) || left) return;
      setState({ ...first, on: false });
      setNotice(t("settings.lost"));
    });
    return () => {
      left = true;
    };
  }, [locale, t]);

  if (state.status === "loading") return null;

  async function toggle(on: boolean) {
    if (busy) return;
    setBusy(true);
    setNotice(on ? t("settings.working") : null);
    // So the check can't put back what this tap turns off.
    await checking.current;
    if (on) {
      const result = await turnOn(locale);
      if (result === "on") setState({ status: "ready", support: "ready", on: true });
      setNotice(t(`settings.${result === "on" ? "enabled" : result}`));
    } else if (await turnOff()) {
      setState({ status: "ready", support: "ready", on: false });
      setNotice(t("settings.disabled"));
    } else setNotice(t("settings.failed"));
    setBusy(false);
  }

  return (
    <section aria-labelledby="daily-push" className="flex flex-col gap-3 border-t pt-6">
      <h2 id="daily-push" className="text-xl font-semibold">
        {t("settings.title")}
      </h2>
      {state.support === "ready" ? (
        <>
          <p className="text-lg">{t(state.on ? "settings.on" : "settings.off")}</p>
          <button
            type="button"
            aria-busy={busy}
            onClick={() => void toggle(!state.on)}
            className="self-start rounded-xl border px-6 py-3 text-lg aria-busy:opacity-80"
          >
            {t(state.on ? "settings.disable" : "settings.enable")}
          </button>
        </>
      ) : (
        <p className="text-lg">{t(`settings.${state.support}`)}</p>
      )}
      <p role="status" aria-live="polite" className="text-base empty:hidden">
        {notice}
      </p>
    </section>
  );
}
