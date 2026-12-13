"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { proposalOf, storedLearned, type LearnedAction, type LearnedItem } from "@/lib/learning";
import type { MemorySource } from "../memory/source";
import { useLearnedText } from "./learned-text";

// "Lo que aprendí de ti" (USER-FLOWS E1), under the capture box: one proposal at a time, from what the
// code learned, with "Yes" and "Not now". Nothing changes without the yes; "Not now" forgets it, so it
// isn't proposed again for a while. "Why?" shows the evidence it rests on. Not in fog mode: on a heavy
// day nothing that can wait is brought up.
type Props = {
  source: Pick<MemorySource, "load" | "answerLearned">;
  // Something changed: the screens that show memory read it again.
  onChanged: () => void;
  // After an answer the card's buttons go: focus moves on (the capture box, for an account).
  onDone?: () => void;
};

type State = { status: "idle" } | { status: "proposal"; item: LearnedItem };

export function LearnedCard({ source, onChanged, onDone }: Props) {
  const t = useTranslations("Learned");
  const text = useLearnedText();
  const headingId = useId();
  const whyId = useId();
  const [state, setState] = useState<State>({ status: "idle" });
  const [why, setWhy] = useState(false);
  const [busy, setBusy] = useState(false);
  // Always there, so screen readers announce what it says after an answer.
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    source
      .load()
      .then((rows) => {
        const fog = rows.some((row) => row.doc === "profile_rules" && row.content.low_energy === true);
        const item = proposalOf(storedLearned(rows.find((row) => row.doc === "learned")?.content));
        if (live && item && !fog) setState({ status: "proposal", item });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [source]);

  const status = (
    <p role="status" aria-live="polite" className="text-lg empty:hidden">
      {notice}
    </p>
  );
  const item = state.status === "proposal" ? state.item : null;
  const question = item && text.question(item);
  if (!item || !question) return <>{null}{status}</>;
  const evidence = text.evidence(item);

  async function answer(action: Extract<LearnedAction, "accept" | "forget">) {
    setBusy(true);
    try {
      const result = await source.answerLearned(item!.id, action);
      // Either way the card goes; a proposal that wasn't saved is still in "Mi memoria".
      setNotice(t(result === "ok" ? (action === "accept" ? "accepted" : "declined") : "failed"));
      setState({ status: "idle" });
      if (result === "ok") onChanged();
      onDone?.();
    } finally {
      setBusy(false);
    }
  }

  // The status stays in the same place whether the card shows or not, so it isn't mounted anew.
  return (
    <>
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-2xl border p-5">
      <h2 id={headingId} className="text-base font-semibold">
        {t("heading")}
      </h2>
      <p className="text-lg">{question}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={busy}
          aria-busy={busy}
          onClick={() => void answer("accept")}
          className="rounded-xl bg-foreground px-5 py-3 text-lg text-background aria-busy:opacity-80"
        >
          {t("yes")}
        </button>
        <button type="button" disabled={busy} aria-busy={busy} onClick={() => void answer("forget")} className="min-h-11 py-2 text-lg underline">
          {t("notNow")}
        </button>
        {evidence && (
          <button
            type="button"
            aria-expanded={why}
            aria-controls={whyId}
            onClick={() => setWhy(!why)}
            className="min-h-11 py-2 text-lg underline"
          >
            {t("why")}
          </button>
        )}
      </div>
      {why && evidence && (
        <p id={whyId} className="text-base">
          {evidence}
        </p>
      )}
    </section>
    {status}
    </>
  );
}
