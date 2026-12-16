"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { parseDocs } from "@/lib/memory/schema";
import { localNow } from "@/lib/time";
import { todayCard, type TodayLine } from "@/lib/today";
import type { MemorySource } from "../memory/source";

// USER-FLOWS I3: "Today: …" when kooki opens, from the person's memory (lib/today.ts), with no model
// call. If memory can't be read or there's nothing for today, there is no card: nothing to fix, nothing
// to feel behind on. Fog mode shows the minimum, under its own heading.
type Props = { source: Pick<MemorySource, "load"> };

export function TodayCard({ source }: Props) {
  const t = useTranslations("Today");
  const format = useFormatter();
  const headingId = useId();
  const [lines, setLines] = useState<TodayLine[]>([]);
  const [fog, setFog] = useState(false);

  useEffect(() => {
    let live = true;
    source
      .load()
      .then((rows) => {
        const { docs } = parseDocs(rows);
        const tz = docs.profile_rules?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (!live) return;
        setLines(todayCard(docs, localNow(new Date(), tz)));
        setFog(docs.profile_rules?.low_energy === true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [source]);

  // In fog mode the card stays, so the minimum is visibly nothing at all.
  if (lines.length === 0 && !fog) return null;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1 border-l-4 border-accent pl-3">
      <h2 id={headingId} className="text-base font-bold">
        {t(fog ? "titleFog" : "title")}
      </h2>
      {lines.length === 0 && <p className="text-base">{t("nothing")}</p>}
      <ul role="list" className="flex flex-col gap-1 text-base">
        {lines.map((line, index) => (
          <li key={`${line.kind}-${index}`}>{lineText(t, format, line)}</li>
        ))}
      </ul>
    </section>
  );
}

function lineText(t: ReturnType<typeof useTranslations<"Today">>, format: ReturnType<typeof useFormatter>, line: TodayLine): string {
  if (line.kind === "payment") return t("payment", { title: line.title, amount: line.amount, in_days: line.in_days });
  if (line.kind === "chore") {
    const last = format.dateTime(new Date(`${line.last}T12:00:00Z`), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
    return t("chore", { name: line.name, last });
  }
  const parts = [line.member ? t("eventOf", { title: line.title, member: line.member, start: line.start }) : t("event", { title: line.title, start: line.start })];
  if (line.leave_at) parts.push(t("leave", { leave_at: line.leave_at }));
  if (line.bring.length > 0) parts.push(t("bring", { bring: line.bring.join(", ") }));
  return parts.join(" · ");
}
