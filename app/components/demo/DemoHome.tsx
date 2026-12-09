"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { MemoryView } from "../memory/MemoryView";
import { demoSource } from "./source";

// USER-FLOWS A2a: the sandbox of Alex, a made-up person. No account, no captcha, no backend:
// everything lives in this browser and "Start over" brings the original back.
export function DemoHome() {
  const t = useTranslations("Demo");
  const locale = useLocale();
  const source = useMemo(() => demoSource(locale), [locale]);
  // A new key makes "Mi memoria" read again after a reset.
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function reset() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await source.reset();
      setRound((n) => n + 1);
      setNotice(t("resetDone"));
    } catch {
      setNotice(t("resetFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="rounded-xl border p-4 text-lg">{t("notice")}</p>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void reset()} aria-busy={busy} className="rounded-xl border px-5 py-3 text-lg aria-busy:opacity-80">
            {t("reset")}
          </button>
          <Link href="/signup" className="min-h-11 py-2 text-lg underline">
            {t("createAccount")}
          </Link>
        </div>
        <p role="status" aria-live="polite" className="min-h-6 text-base">
          {notice}
        </p>
      </div>
      <MemoryView key={round} source={source} />
    </div>
  );
}
