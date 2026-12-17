"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { clearSteps } from "../capture/Breakdown";
import { Capture } from "../capture/Capture";
import { MemoryView } from "../memory/MemoryView";
import { LearnedCard } from "../learned/LearnedCard";
import { FogHello } from "../today/FogHello";
import { FogToggle } from "../today/FogToggle";
import { NextCard } from "../today/NextCard";
import { TodayCard } from "../today/TodayCard";
import { demoSource } from "./source";
import { demoBreakdown, demoTurn } from "./turn";

// USER-FLOWS A2a: the sandbox of Alex, a made-up person. No account, no captcha: Alex's memory lives
// in this browser, each capture goes through /api/demo/turn (or a scripted reply), and "Start over"
// brings the original back.
export function DemoHome() {
  const t = useTranslations("Demo");
  const locale = useLocale();
  const source = useMemo(() => demoSource(locale), [locale]);
  const send = useMemo(() => demoTurn(source, locale), [source, locale]);
  const breakDown = useMemo(() => demoBreakdown(source, locale), [source, locale]);
  // A new key makes "Mi memoria" read again after a reset.
  const [round, setRound] = useState(0);
  // Only a reset brings a proposal back; after an answer the card keeps saying how it went.
  const [resets, setResets] = useState(0);
  // Once a capture is answered the Now Card has the one question on screen: the proposal steps aside.
  const [captured, setCaptured] = useState(false);
  const [fog, setFog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function reset() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await source.reset();
      clearSteps();
      setRound((n) => n + 1);
      setResets((n) => n + 1);
      setCaptured(false);
      setNotice(t("resetDone"));
    } catch {
      setNotice(t("resetFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <p className="rounded-xl border p-3 text-base sm:p-4 sm:text-lg">{t("notice")}</p>
      <Capture
        focus={["kids_school"]}
        send={send}
        memory={source}
        samples={[
          { sample: "flyer", label: t("samples.flyer"), src: `/demo/flyer.${locale}.jpg` },
          { sample: "meal", label: t("samples.meal"), src: "/demo/meal.jpg" },
        ]}
        archiveAnchor="doc-archive"
        onAnswered={() => {
          setNotice(null);
          setCaptured(true);
          setRound((n) => n + 1);
        }}
        onMemoryChanged={() => setRound((n) => n + 1)}
        breakDown={breakDown}
        fog={fog}
      />
      {/* Under the box, so on a small phone the box is on the first screen. */}
      {fog && <FogHello />}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void reset()} aria-busy={busy} className="rounded-xl border px-5 py-3 text-lg aria-busy:opacity-80">
            {t("reset")}
          </button>
          <Link href="/signup" className="min-h-11 py-2 text-lg underline">
            {t("createAccount")}
          </Link>
        </div>
        <p role="status" aria-live="polite" className="text-base empty:hidden">
          {notice}
        </p>
      </div>
      {!captured && <NextCard key={`next-${resets}`} source={source} breakDown={breakDown} fog={fog} round={round} onChanged={() => setRound((n) => n + 1)} />}
      {!captured && !fog && <LearnedCard key={`learned-${resets}`} source={source} onChanged={() => setRound((n) => n + 1)} />}
      <FogToggle key={`fog-${round}`} source={source} onChanged={() => setRound((n) => n + 1)} onRead={setFog} />
      <TodayCard key={`today-${round}`} source={source} />
      <MemoryView key={`memory-${round}`} source={source} />
    </div>
  );
}
