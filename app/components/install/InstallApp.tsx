"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { install, installWay, mayOfferInstall, onInstallChange, passInstall } from "./install";

const STEPS = ["share", "add", "open"] as const;

// USER-FLOWS A1, E5 and F: how to put kooki on the home screen. The landing has only the button; the
// signed-in screen has a card with "Not now"; Settings always has it, also for a browser that gives no
// button. Nothing shows once kooki runs as an installed app.
export function InstallApp({ place }: { place: "landing" | "home" | "settings" }) {
  const t = useTranslations("Install");
  const way = useSyncExternalStore(onInstallChange, installWay, () => null);
  const mayOffer = useSyncExternalStore(onInstallChange, mayOfferInstall, () => false);
  const headingId = useId();
  const stepsId = useId();
  const [steps, setSteps] = useState(false);
  const [done, setDone] = useState(false);
  // Its button goes once it's installed: focus moves to the outcome, so it isn't lost.
  const outcome = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (done) outcome.current?.focus();
  }, [done]);

  async function start() {
    if (way === "apple") return setSteps((shown) => !shown);
    if (await install()) setDone(true);
    // Closing the browser's dialog is a "Not now" too.
    else if (place === "home") passInstall();
  }

  if (done) {
    return (
      <p ref={outcome} tabIndex={-1} role="status" className="text-lg">
        {t("done")}
      </p>
    );
  }
  if (way === null || way === "installed") return null;
  if (way === "manual" && place !== "settings") return null;
  if (place === "home" && !mayOffer) return null;

  const button = (
    <button
      type="button"
      onClick={() => void start()}
      {...(way === "apple" && { "aria-expanded": steps, "aria-controls": stepsId })}
      className="self-start rounded-xl border px-5 py-3 text-lg"
    >
      {t(way === "apple" ? "how" : "install")}
    </button>
  );
  const how = way === "apple" && steps && (
    <ol id={stepsId} className="flex list-decimal flex-col gap-2 pl-6 text-lg">
      {STEPS.map((step) => (
        <li key={step}>{t(`steps.${step}`)}</li>
      ))}
    </ol>
  );

  if (place === "landing") {
    return (
      <div className="flex flex-col gap-3">
        {button}
        {how}
      </div>
    );
  }
  return (
    <section aria-labelledby={headingId} className={`flex flex-col gap-3 ${place === "home" ? "rounded-2xl border p-5" : "border-t pt-6"}`}>
      <h2 id={headingId} className={place === "home" ? "sr-only" : "text-xl font-semibold"}>
        {t("title")}
      </h2>
      <p className="text-lg">{t(way === "manual" ? "manual" : "what")}</p>
      {way !== "manual" && (
        <div className="flex flex-wrap items-center gap-3">
          {button}
          {place === "home" && (
            <button type="button" onClick={passInstall} className="min-h-11 py-2 text-lg underline">
              {t("notNow")}
            </button>
          )}
        </div>
      )}
      {how}
    </section>
  );
}
