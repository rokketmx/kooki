"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useId, useState } from "react";
import type { Evidence, Hint } from "@/lib/proactive";
import { MAX_FREE_MINUTES } from "@/lib/schedule";
import type { Deadline, Reply } from "@/lib/turn-result";

const WEEK = 6;

// The Now Card: what kooki understood, one next action and at most one question. "Why?" explains
// the question from the hint's evidence (computed by code), never from model text.
export function NowCard({ reply, deadlines, freeMinutes }: { reply: Reply; deadlines: readonly Deadline[]; freeMinutes: number }) {
  const t = useTranslations("Capture");
  const format = useFormatter();
  const [why, setWhy] = useState(false);
  const whyId = useId();

  return (
    <div className="flex flex-col gap-4 rounded-2xl border p-5">
      <p className="text-lg">{reply.text}</p>
      {reply.next_action && (
        <p className="text-lg font-semibold">
          {t("nextAction", { title: reply.next_action.title, minutes: reply.next_action.minutes })}
          {freeMinutes > 0 && freeMinutes < MAX_FREE_MINUTES && (
            <span className="block text-base font-normal">{t("freeTime", { minutes: freeMinutes })}</span>
          )}
        </p>
      )}
      {reply.question && <p className="text-lg">{reply.question}</p>}
      {deadlines.length > 0 && (
        <ul role="list" aria-label={t("deadlines.label")} className="flex flex-col gap-1 text-base">
          {deadlines.map((deadline, index) => (
            <li key={`${deadline.kind}-${index}`}>
              {t(`deadlines.${deadline.kind}`, {
                title: deadline.title,
                in_days: deadline.in_days,
                day: format.dateTime(new Date(`${deadline.date}T12:00:00Z`), {
                  timeZone: "UTC",
                  weekday: "long",
                  // Past a week, a weekday alone is ambiguous: add the date.
                  ...(deadline.in_days > WEEK && { day: "numeric", month: "long" }),
                }),
                amount: deadline.amount ?? 0,
                bring: deadline.bring ?? "",
              })}
            </li>
          ))}
        </ul>
      )}
      {reply.hint && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            aria-expanded={why}
            aria-controls={whyId}
            onClick={() => setWhy(!why)}
            className="min-h-11 self-start py-2 text-lg underline"
          >
            {t("why")}
          </button>
          {why && (
            <ul id={whyId} className="flex list-disc flex-col gap-1 pl-6 text-base">
              {reply.hint.evidence.map((evidence) => (
                <EvidenceLine key={`${evidence.doc}-${evidence.id ?? ""}`} hint={reply.hint!} evidence={evidence} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// One line per piece of evidence, from the real numbers. Every (type, doc) pair lib/proactive.ts
// produces has its template (i18n/i18n.test.ts); anything else is left out rather than made up.
function EvidenceLine({ hint, evidence }: { hint: Hint; evidence: Evidence }) {
  const t = useTranslations("Capture.evidence");
  const key = `${hint.type}.${evidence.doc}`;
  return t.has(key) ? <li>{t(key, evidence.fields)}</li> : null;
}
