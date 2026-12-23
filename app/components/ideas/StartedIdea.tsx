"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { ideaTitle } from "@/lib/memory/ideas";
import { Breakdown, forgetStarted, forgetSteps, rememberStarted, type BreakDown } from "../capture/Breakdown";
import type { MemorySource } from "../memory/source";

export type Idea = { id: string; text: string };
export type IdeaSettled = "archived" | "later";

type Props = {
  idea: Idea;
  source: Pick<MemorySource, "reviewIdea">;
  breakDown?: BreakDown;
  onProgress?: (done: readonly boolean[]) => void;
  // Closed in one tap: the card says so and moves on.
  onSettled: (outcome: IdeaSettled) => void;
};

// "Empezar con esta" (USER-FLOWS D): under the idea, shown as the next action, its "Hazlo más pequeño",
// and it closes like a follow-up. "Ya lo hice" files it in Archived (it can be restored); "Después" keeps
// it parked until Saturday. While its steps are under way only "Después" shows next to the step's
// "Hecho", one way to finish at a time; once every step is done the card asks whether the whole thing is.
export function StartedIdea({ idea, source, breakDown, onProgress, onSettled }: Props) {
  const t = useTranslations("Ideas.started");
  const [steps, setSteps] = useState<"none" | "doing" | "done">("none");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const onFinished = useCallback(() => setSteps("done"), []);
  const onShown = useCallback(() => setSteps((now) => (now === "none" ? "doing" : now)), []);
  const title = ideaTitle(idea.text);

  // The "Ahora" card brings it back after a reload, until it's closed.
  useEffect(() => rememberStarted(idea.id), [idea.id]);

  async function settle(action: "archive" | "later") {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const outcome = await source.reviewIdea(idea.id, action);
    setBusy(false);
    // "gone": deleted from another tab meanwhile; there's nothing left to close.
    if (outcome !== "ok" && outcome !== "gone") return setFailed(true);
    forgetSteps(idea.id);
    forgetStarted();
    onSettled(action === "archive" ? "archived" : "later");
  }

  return (
    <>
      {breakDown && (
        <Breakdown
          key={idea.id}
          storeKey={idea.id}
          title={title}
          breakDown={breakDown}
          onProgress={(done) => {
            setSteps(done.every(Boolean) ? "done" : "doing");
            onProgress?.(done);
          }}
          onFinished={onFinished}
          onShown={onShown}
        />
      )}
      {steps === "done" && <p className="text-lg">{t("allDone")}</p>}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {steps !== "doing" && (
          <button
            type="button"
            aria-busy={busy}
            aria-label={t("doneItem", { title })}
            onClick={() => void settle("archive")}
            className={`min-h-11 rounded-xl px-5 py-2 text-lg aria-busy:opacity-60 ${steps === "done" ? "bg-accent text-on-accent" : "border"}`}
          >
            {t("done")}
          </button>
        )}
        <button
          type="button"
          aria-busy={busy}
          aria-label={t("laterItem", { title })}
          onClick={() => void settle("later")}
          className="min-h-11 py-2 text-lg underline aria-busy:opacity-60"
        >
          {t("later")}
        </button>
      </div>
      <p role="status" aria-live="polite" className="text-base empty:hidden">
        {failed ? t("failed") : null}
      </p>
    </>
  );
}
