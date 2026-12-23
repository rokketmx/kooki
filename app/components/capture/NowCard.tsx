"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type Ref } from "react";
import type { Evidence, Hint } from "@/lib/proactive";
import { MAX_FREE_MINUTES } from "@/lib/schedule";
import type { Agenda, Deadline, Reply, Weekly } from "@/lib/turn-result";
import { IdeaReview } from "../ideas/IdeaReview";
import { StartedIdea, type Idea, type IdeaSettled } from "../ideas/StartedIdea";
import type { MemorySource } from "../memory/source";
import { Breakdown, type BreakDown } from "./Breakdown";

const WEEK = 6;

// The Now Card: what kooki understood, one next action and at most one question. "Why?" explains
// the question from the hint's evidence (computed by code), never from model text.
type Props = {
  reply: Reply;
  deadlines: readonly Deadline[];
  agenda: Agenda;
  freeMinutes: number;
  memory: Pick<MemorySource, "confirmWeekly" | "deleteItem" | "load" | "reviewIdea">;
  // This turn filed something in the parked ideas: "Ver mis ideas" is offered.
  ideas?: boolean;
  // Fog mode: no reviewing ideas and no weekly events to confirm, only the answer and its action.
  fog?: boolean;
  onMemoryChanged?: () => void;
  // "Not now" on the question: it goes away (and the account counts it, for "Lo que aprendí de ti").
  onDismissHint: () => void;
  // "Hazlo más pequeño" under the next action, and which of its steps are done.
  breakDown?: BreakDown;
  onBreakdownProgress?: (done: readonly boolean[]) => void;
};

// A weekday (1 = Monday … 7 = Sunday) as a date the formatter can name: 1–7 Jan 2024 run Monday to Sunday.
const weekdayDate = (day: number) => new Date(Date.UTC(2024, 0, day, 12));
const dayOf = (date: string) => new Date(`${date}T12:00:00Z`);

export function NowCard({ reply, deadlines, agenda, freeMinutes, memory, ideas, fog = false, onMemoryChanged, onDismissHint, breakDown, onBreakdownProgress }: Props) {
  const t = useTranslations("Capture");
  const tIdeas = useTranslations("Ideas.started");
  const format = useFormatter();
  const [why, setWhy] = useState(false);
  const whyId = useId();
  // "Not now" goes away with the question: focus lands on the card instead of getting lost.
  const card = useRef<HTMLDivElement>(null);
  // "Revisar ideas": once it's open, the question about the ideas is answered; once an idea is chosen,
  // it is the next action.
  const [reviewing, setReviewing] = useState(false);
  const [started, setStarted] = useState<Idea | null>(null);
  // The idea picked was closed: the card says so, and the review is there again for the rest.
  const [settled, setSettled] = useState<IdeaSettled | null>(null);
  const startedRef = useRef<HTMLParagraphElement>(null);
  const offerReview = (ideas === true || reply.hint?.type === "idea_review") && started === null && !fog;
  const hint = reviewing ? null : reply.hint;

  useEffect(() => {
    if (started !== null) startedRef.current?.focus();
  }, [started]);

  return (
    <div ref={card} tabIndex={-1} className="flex flex-col gap-4 rounded-2xl border p-5">
      {/* What kooki understood stays small: the next action is what the eye should land on. */}
      <p className="text-base text-muted">{reply.text || t("noted")}</p>
      {started !== null && <NextStep label={t("startedLabel")} title={started.text} titleRef={startedRef} />}
      {started !== null && (
        <StartedIdea
          key={started.id}
          idea={started}
          source={memory}
          breakDown={breakDown}
          onProgress={onBreakdownProgress}
          onSettled={(outcome) => {
            setStarted(null);
            setSettled(outcome);
            onMemoryChanged?.();
            card.current?.focus();
          }}
        />
      )}
      {settled !== null && started === null && <p className="text-lg">{tIdeas(`settled.${settled}`)}</p>}
      {reply.next_action && started === null && (
        <NextStep
          label={t("nextLabel")}
          title={reply.next_action.title}
          minutes={t("minutes", { minutes: reply.next_action.minutes })}
          note={freeMinutes > 0 && freeMinutes < MAX_FREE_MINUTES ? t("freeTime", { minutes: freeMinutes }) : undefined}
        />
      )}
      {reply.next_action && started === null && breakDown && (
        <Breakdown title={reply.next_action.title} breakDown={breakDown} onProgress={onBreakdownProgress} />
      )}
      {/* One action per answer: the time to leave shows when there's no other next step. */}
      {agenda.leave && !reply.next_action && started === null && <p className="text-lg">{t("leave", { ...agenda.leave })}</p>}
      {reply.question && !reviewing && <p className="text-lg">{reply.question}</p>}
      {offerReview && (
        <IdeaReview
          source={memory}
          onOpen={() => setReviewing(true)}
          onStart={(idea) => {
            setSettled(null);
            setStarted(idea);
          }}
          onChanged={onMemoryChanged}
        />
      )}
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
      {/* Only the nearest new clash; any other comes up later as a hint. */}
      {agenda.clashes.length > 0 && (
        <ul role="list" aria-label={t("clashes.label")} className="flex flex-col gap-1 text-base">
          {agenda.clashes.slice(0, 1).map((clash) => (
            <li key={`${clash.first.id}-${clash.second.id}`}>
              {t("clashes.line", {
                first: clash.first.title,
                first_start: clash.first.start,
                second: clash.second.title,
                second_start: clash.second.start,
                in_days: clash.in_days,
                // The weekday names it; past a week it would be ambiguous, but clashes look 7 days ahead.
                day: format.dateTime(dayOf(clash.date), { timeZone: "UTC", weekday: "long" }),
              })}
            </li>
          ))}
        </ul>
      )}
      {agenda.weekly.length > 0 && !fog && (
        <div className="flex flex-col gap-3">
          <p className="text-base">{t("weekly.intro", { count: agenda.weekly.length })}</p>
          <ul role="list" className="flex flex-col gap-3">
            {agenda.weekly.map((weekly) => (
              <WeeklyRow key={weekly.id} weekly={weekly} memory={memory} onChanged={onMemoryChanged} />
            ))}
          </ul>
        </div>
      )}
      {hint && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-6">
            <button
              type="button"
              aria-expanded={why}
              aria-controls={whyId}
              onClick={() => setWhy(!why)}
              className="min-h-11 py-2 text-lg underline"
            >
              {t("why")}
            </button>
            <button
              type="button"
              onClick={() => {
                onDismissHint();
                card.current?.focus();
              }}
              className="min-h-11 py-2 text-lg underline"
            >
              {t("notNow")}
            </button>
          </div>
          {why && (
            <ul id={whyId} className="flex list-disc flex-col gap-1 pl-6 text-base">
              {hint.evidence.map((evidence) => (
                <EvidenceLine key={`${evidence.doc}-${evidence.id ?? ""}`} hint={hint} evidence={evidence} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// The one next action, in its own box: the largest text on the card, with its minutes apart.
export function NextStep({ label, title, minutes, note, titleRef }: { label: string; title: string; minutes?: string; note?: string; titleRef?: Ref<HTMLParagraphElement> }) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-2 rounded-xl border border-accent-line bg-accent-soft p-4 text-accent-ink">
      <p id={labelId} className="text-base">
        {label}
      </p>
      <p ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="text-2xl font-bold break-words">
        {title}
      </p>
      {minutes && (
        <p>
          <span className="inline-block rounded-full border border-accent-ink px-3 py-0.5 text-base">{minutes}</span>
        </p>
      )}
      {note && <p className="text-base">{note}</p>}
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

// One weekly event kooki proposed: it counts only once the person confirms it (USER-FLOWS I2). "Remove"
// deletes it; nothing else was built on it yet.
function WeeklyRow({ weekly, memory, onChanged }: { weekly: Weekly; memory: Props["memory"]; onChanged?: () => void }) {
  const t = useTranslations("Capture.weekly");
  const format = useFormatter();
  const [state, setState] = useState<"open" | "busy" | "confirmed" | "removed" | "failed">("open");
  const row = useRef<HTMLLIElement>(null);
  const days = format.list(
    weekly.days.map((day) => format.dateTime(weekdayDate(day), { timeZone: "UTC", weekday: "long" })),
    { type: "conjunction" },
  );
  const line = weekly.member
    ? t("lineFor", { title: weekly.title, member: weekly.member, days, start: weekly.start })
    : t("line", { title: weekly.title, days, start: weekly.start });
  const done = state === "confirmed" || state === "removed";

  // The buttons go away once it's settled: focus stays on the row instead of getting lost.
  useEffect(() => {
    if (done) row.current?.focus();
  }, [done]);

  async function run(action: () => Promise<string>, result: "confirmed" | "removed") {
    if (state === "busy") return;
    setState("busy");
    const outcome = await action();
    // Already gone (deleted from another tab): nothing left to confirm or remove.
    if (outcome === "ok" || outcome === "gone") {
      setState(result);
      onChanged?.();
    } else setState("failed");
  }

  return (
    <li ref={row} tabIndex={-1} className="flex flex-col gap-2">
      <p className="text-lg">{line}</p>
      {!done && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            aria-busy={state === "busy"}
            onClick={() => void run(() => memory.confirmWeekly(weekly.id), "confirmed")}
            aria-label={t("confirmItem", { title: weekly.title })}
            className="rounded-xl bg-accent px-5 py-3 text-lg text-on-accent"
          >
            {t("confirm")}
          </button>
          <button
            type="button"
            aria-busy={state === "busy"}
            onClick={() => void run(() => memory.deleteItem("calendar_context", weekly.id), "removed")}
            aria-label={t("removeItem", { title: weekly.title })}
            className="min-h-11 py-2 text-lg underline"
          >
            {t("remove")}
          </button>
        </div>
      )}
      {/* Always mounted, so screen readers announce what lands in it. */}
      <p role="status" aria-live="polite" className="min-h-6 text-base">
        {done ? t(state, { title: weekly.title }) : state === "failed" ? t("failed") : null}
      </p>
    </li>
  );
}
