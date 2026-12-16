"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { ideaTitle } from "@/lib/memory/ideas";
import { parseDocs } from "@/lib/memory/schema";
import { nextUp, type NextUp } from "@/lib/next-up";
import { localNow } from "@/lib/time";
import { Breakdown, type BreakDown } from "../capture/Breakdown";
import { NextStep } from "../capture/NowCard";
import { IdeaReview } from "../ideas/IdeaReview";
import type { MemorySource } from "../memory/source";

type Props = {
  source: Pick<MemorySource, "load" | "reviewIdea">;
  breakDown?: BreakDown;
  fog: boolean;
  onChanged?: () => void;
};

// "Ahora" (USER-FLOWS I3b): when kooki opens, the one thing to pick up from memory (lib/next-up.ts),
// with "Hazlo más pequeño" under it, or the parked ideas one at a time. No model call to show it. It
// says where it comes from, so it never feels made up; nothing to pick up → no card.
export function NextCard({ source, breakDown, fog, onChanged }: Props) {
  const t = useTranslations("Next");
  const tc = useTranslations("Capture");
  const format = useFormatter();
  const headingId = useId();
  const [next, setNext] = useState<NextUp>(null);
  const [tz, setTz] = useState<string>();
  const [started, setStarted] = useState<string | null>(null);
  const startedRef = useRef<HTMLParagraphElement>(null);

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
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [source, fog]);

  useEffect(() => {
    if (started !== null) startedRef.current?.focus();
  }, [started]);

  if (next === null || (fog && next.kind === "ideas")) return null;

  let body;
  if (started !== null) {
    body = (
      <>
        <NextStep label={tc("startedLabel")} title={started} titleRef={startedRef} />
        {breakDown && <Breakdown title={ideaTitle(started)} breakDown={breakDown} />}
      </>
    );
  } else if (next.kind === "ideas") {
    body = (
      <>
        <p className="text-lg">{t("ideas", { count: next.count })}</p>
        <IdeaReview source={source} onStart={setStarted} onChanged={onChanged} />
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
        {breakDown && <Breakdown title={ideaTitle(title)} breakDown={breakDown} />}
        <p className="text-base">{t("update")}</p>
      </>
    );
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4 rounded-2xl border p-5">
      <h2 id={headingId} className="text-lg font-bold">
        {t("title")}
      </h2>
      {body}
    </section>
  );
}
