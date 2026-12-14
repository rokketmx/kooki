"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { currentSubscription, mayOffer, passOffer, pushSupport, turnOn } from "./push";

type State = "checking" | "ask" | "install" | "on" | "declined" | "failed" | "hidden";

async function firstState(): Promise<State> {
  const support = pushSupport();
  if (!mayOffer() || (support !== "ready" && support !== "install")) return "hidden";
  if (support === "install") return "install";
  const subscription = await currentSubscription().catch(() => null);
  return subscription ? "hidden" : "ask";
}

// USER-FLOWS E3: right after the person took a question up, kooki offers the daily card once. On an
// iPhone that hasn't added kooki to the home screen it first says how. "Not now" (or the browser saying
// no) keeps it away for 14 days; it is never offered again on a device that already gets it.
export function PushOffer({ onDone }: { onDone: () => void }) {
  const t = useTranslations("Push");
  const locale = useLocale();
  const headingId = useId();
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  // After "Yes" its buttons go: focus moves to the outcome, so it isn't lost.
  const outcome = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    void firstState().then(setState);
  }, []);

  const done = state === "on" || state === "declined" || state === "failed";
  useEffect(() => {
    if (done) outcome.current?.focus();
  }, [done]);

  if (state === "checking" || state === "hidden") return null;

  function pass() {
    passOffer();
    setState("hidden");
    onDone();
  }

  async function accept() {
    if (busy) return;
    setBusy(true);
    const result = await turnOn(locale);
    // A failure isn't the person's no, but it isn't offered again soon either: Settings has it.
    if (result === "failed") passOffer();
    setState(result);
    setBusy(false);
  }


  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-2xl border p-5">
      <h2 id={headingId} className="sr-only">
        {t("offer.title")}
      </h2>
      {state === "ask" && (
        <>
          <p className="text-lg">{t("offer.question")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              aria-busy={busy}
              onClick={() => void accept()}
              className="rounded-xl bg-foreground px-5 py-3 text-lg text-background aria-busy:opacity-80"
            >
              {t("offer.yes")}
            </button>
            <button type="button" onClick={pass} className="min-h-11 py-2 text-lg underline">
              {t("offer.notNow")}
            </button>
          </div>
        </>
      )}
      {state === "install" && (
        <>
          <p className="text-lg">{t("offer.install")}</p>
          <button type="button" onClick={pass} className="self-start rounded-xl border px-5 py-3 text-lg">
            {t("offer.ok")}
          </button>
        </>
      )}
      <p ref={outcome} tabIndex={-1} role="status" aria-live="polite" className="text-lg empty:hidden">
        {done ? t(`offer.${state}`) : null}
      </p>
      {done && (
        <button type="button" onClick={onDone} className="self-start min-h-11 py-2 text-lg underline">
          {t("offer.close")}
        </button>
      )}
    </section>
  );
}
