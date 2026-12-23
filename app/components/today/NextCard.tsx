"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ideaTitle } from "@/lib/memory/ideas";
import { parseDocs } from "@/lib/memory/schema";
import { nextUp, type NextUp } from "@/lib/next-up";
import { localNow } from "@/lib/time";
import { Breakdown, forgetStarted, forgetSteps, startedId, type BreakDown } from "../capture/Breakdown";
import { NextStep } from "../capture/NowCard";
import { IdeaReview } from "../ideas/IdeaReview";
import { StartedIdea, type Idea, type IdeaSettled } from "../ideas/StartedIdea";
import type { MemorySource } from "../memory/source";

type Props = {
  source: Pick<MemorySource, "load" | "reviewIdea" | "settleFollowup">;
  breakDown?: BreakDown;
  fog: boolean;
  // Bumped when memory changed somewhere else on the page (Mi memoria in the demo): read it again.
  round?: number;
  onChanged?: () => void;
};
type Notice = "done" | "tomorrow" | "failed" | IdeaSettled | null;

// "Ahora" (USER-FLOWS I3b): when kooki opens, the one thing to pick up from memory (lib/next-up.ts).
// A follow-up closes in one tap: "Ya lo hice" or "Mañana", and the card moves on to what's next, or
// says nothing is left. "Hazlo más pequeño" goes one step at a time; once every step is done the card
// asks whether the whole thing is. Or the parked ideas, one at a time: the one picked closes the same
// way (StartedIdea). No model call to show it.
export function NextCard({ source, breakDown, fog, round = 0, onChanged }: Props) {
  const t = useTranslations("Next");
  const tc = useTranslations("Capture");
  const ti = useTranslations("Ideas.started");
  const format = useFormatter();
  const headingId = useId();
  const [next, setNext] = useState<NextUp>(null);
  const [tz, setTz] = useState<string>();
  const [started, setStarted] = useState<Idea | null>(null);
  const [stepsDone, setStepsDone] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [reads, setReads] = useState(0);
  const startedRef = useRef<HTMLParagraphElement>(null);
  // An idea brought back after a reload leaves the focus where it is: only a tap moves it.
  const restored = useRef(false);
  const card = useRef<HTMLElement>(null);
  const onStepsDone = useCallback(() => setStepsDone(true), []);

  useEffect(() => {
    let live = true;
    source
      .load()
      .then((rows) => {
        const { docs } = parseDocs(rows);
        const zone = docs.profile_rules?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (!live) return;
        setTz(zone);
        setNext(nextUp(docs, new Date(), localNow(new Date(), zone).date, fog));
        // The idea started before a reload, while it's still parked.
        const id = startedId();
        const idea = id ? docs.parking_lot?.ideas.find((parked) => parked.id === id) : undefined;
        if (id && !idea) forgetStarted();
        if (idea) {
          setStarted((now) => {
            if (now) return now;
            restored.current = true;
            return { id: idea.id, text: idea.text };
          });
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [source, fog, round, reads]);

  useEffect(() => {
    if (started !== null && !restored.current) startedRef.current?.focus();
    restored.current = false;
  }, [started]);

  function ideaSettled(outcome: IdeaSettled) {
    setStarted(null);
    setNotice(outcome);
    setReads((n) => n + 1);
    onChanged?.();
    card.current?.focus();
  }

  async function settle(id: string, action: "done" | "tomorrow") {
    if (busy) return;
    setBusy(true);
    try {
      const outcome = await source.settleFollowup(id, action);
      // Already gone (another tab closed it): it's settled all the same.
      if (outcome === "ok" || outcome === "gone") {
        forgetSteps(id);
        setStepsDone(false);
        setNotice(action);
        setReads((n) => n + 1);
        onChanged?.();
        card.current?.focus();
      } else setNotice("failed");
    } finally {
      setBusy(false);
    }
  }

  // After closing something the card stays, to say so and what's next (or that nothing is left).
  if (next === null && (notice === null || notice === "failed")) return null;
  if (next?.kind === "ideas" && fog) return null;

  let body = null;
  if (next === null) {
    body = <p className="text-lg">{t("clear")}</p>;
  } else if (started !== null) {
    body = (
      <>
        <NextStep label={tc("startedLabel")} title={started.text} titleRef={startedRef} />
        <StartedIdea key={started.id} idea={started} source={source} breakDown={breakDown} onSettled={ideaSettled} />
      </>
    );
  } else if (next.kind === "ideas") {
    body = (
      <>
        <p className="text-lg">{t("ideas", { count: next.count })}</p>
        <IdeaReview
          source={source}
          onStart={(idea) => {
            // What the last tap said is about something else: the idea is what's at hand now.
            setNotice(null);
            setStarted(idea);
          }}
          onChanged={onChanged}
        />
      </>
    );
  } else {
    const waiting = next.status === "waiting_reply";
    const title = next.contact
      ? t(waiting ? "waitFrom" : "sendTo", { topic: next.topic, contact: next.contact })
      : t(waiting ? "wait" : "send", { topic: next.topic });
    const day = format.dateTime(new Date(next.created_at), { timeZone: tz, weekday: "long", day: "numeric", month: "long" });
    body = (
      <>
        <NextStep label={tc("nextLabel")} title={title} note={t("from", { day })} />
        {breakDown && <Breakdown key={next.id} storeKey={next.id} title={ideaTitle(title)} breakDown={breakDown} onFinished={onStepsDone} />}
        {stepsDone && <p className="text-lg">{t("allDone")}</p>}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <button
            type="button"
            aria-busy={busy}
            aria-label={t("doneItem", { title })}
            onClick={() => void settle(next.id, "done")}
            className={`min-h-11 rounded-xl px-5 py-2 text-lg aria-busy:opacity-60 ${stepsDone ? "bg-accent text-on-accent" : "border"}`}
          >
            {t("done")}
          </button>
          <button
            type="button"
            aria-busy={busy}
            aria-label={t("tomorrowItem", { title })}
            onClick={() => void settle(next.id, "tomorrow")}
            className="min-h-11 py-2 text-lg underline aria-busy:opacity-60"
          >
            {t("tomorrow")}
          </button>
        </div>
      </>
    );
  }

  return (
    <section ref={card} tabIndex={-1} aria-labelledby={headingId} className="flex flex-col gap-4 rounded-2xl border p-5">
      <h2 id={headingId} className="text-lg font-bold">
        {t("title")}
      </h2>
      {/* Always mounted, so a screen reader hears what a tap did. */}
      <p role="status" aria-live="polite" className="text-base empty:hidden">
        {notice === "archived" || notice === "later" ? ti(`settled.${notice}`) : notice ? t(`settled.${notice}`) : null}
      </p>
      {body}
    </section>
  );
}
