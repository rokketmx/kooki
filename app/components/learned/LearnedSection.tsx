"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { storedLearned, type LearnedAction, type LearnedItem } from "@/lib/learning";
import type { DocRow, Outcome } from "../memory/source";
import { useLearnedText } from "./learned-text";

// "Mi memoria → Lo que aprendí de ti" (USER-FLOWS E2): each learning with what it is, whether it's in
// use and the evidence behind it. A proposal can be accepted; anything can be forgotten (value and
// evidence go) or started over (learned again only from what comes next).
type Props = {
  // Missing until kooki has worked something out (an account's first days).
  row: DocRow | undefined;
  onAnswer: (id: string, action: LearnedAction) => Promise<Outcome>;
};

const SECONDARY = "rounded-xl border px-5 py-3 text-lg aria-busy:opacity-80";
const QUIET = "min-h-11 py-2 text-lg underline";

export function LearnedSection({ row, onAnswer }: Props) {
  const t = useTranslations("Learned");
  const tMemory = useTranslations("Memory");
  const headingId = useId();
  const items = storedLearned(row?.content).items;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-xl border p-4">
      <h2 id={headingId} className="text-xl font-semibold">
        {tMemory("docs.learned")}
      </h2>
      <p className="text-base">{t("intro")}</p>
      {items.length === 0 ? (
        <p className="text-base">{t("empty")}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-4">
            {items.map((item) => (
              <LearnedRow key={item.id} item={item} onAnswer={(action) => onAnswer(item.id, action)} />
            ))}
          </ul>
          <p className="text-base">{t("resetHelp")}</p>
        </>
      )}
    </section>
  );
}

function LearnedRow({ item, onAnswer }: { item: LearnedItem; onAnswer: (action: LearnedAction) => Promise<Outcome> }) {
  const t = useTranslations("Learned");
  const tMemory = useTranslations("Memory");
  const text = useLearnedText();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const title = text.title(item);
  const value = text.value(item);
  const evidence = text.evidence(item);

  async function run(action: LearnedAction) {
    setBusy(true);
    setNotice(null);
    try {
      const result = await onAnswer(action);
      setNotice(result === "ok" ? t(`done.${action}`) : result === "signed_out" ? null : tMemory(`errors.${result}`));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-2">
      <p className="text-lg">{title}</p>
      {value && <p className="text-base">{value}</p>}
      <p className="text-base">{t(`status.${item.status}`)}</p>
      {evidence && <p className="text-base">{evidence}</p>}
      <div className="flex flex-wrap items-center gap-4">
        {item.status === "proposed" && (
          <button type="button" disabled={busy} aria-busy={busy} onClick={() => void run("accept")} className={SECONDARY} aria-label={t("acceptItem", { item: title })}>
            {t("accept")}
          </button>
        )}
        {item.status !== "forgotten" && (
          <button type="button" disabled={busy} aria-busy={busy} onClick={() => void run("forget")} className={QUIET} aria-label={t("forgetItem", { item: title })}>
            {t("forget")}
          </button>
        )}
        <button type="button" disabled={busy} aria-busy={busy} onClick={() => void run("reset")} className={QUIET} aria-label={t("resetItem", { item: title })}>
          {t("reset")}
        </button>
      </div>
      <p role="status" aria-live="polite" className="min-h-6 text-base">
        {notice}
      </p>
    </li>
  );
}
