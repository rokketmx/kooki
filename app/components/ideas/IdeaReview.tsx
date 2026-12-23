"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { reviewRound, type IdeaAction } from "@/lib/memory/ideas";
import { parseDocs, type DocData } from "@/lib/memory/schema";
import { localNow } from "@/lib/time";
import type { MemorySource } from "../memory/source";
import type { Idea as Started } from "./StartedIdea";

type Idea = DocData["parking_lot"]["ideas"][number];
type State =
  | { status: "closed"; failed: boolean }
  | { status: "loading" }
  | { status: "empty" }
  | { status: "reviewing"; ideas: Idea[]; index: number; later: number; busy: boolean; note: "later" | "archived" | "notSaved" | null }
  | { status: "finished"; later: number };

type Props = {
  source: Pick<MemorySource, "load" | "reviewIdea">;
  // The person opened it: the Now Card's question about the ideas is answered.
  onOpen?: () => void;
  // "Empezar con esta": the idea becomes the next action, and the review ends.
  onStart: (idea: Started) => void;
  onChanged?: () => void;
};

// "Revisar ideas" (USER-FLOWS D): the parked ideas one at a time, on this same card, to pick one to
// start with. No model call. "Después" brings it back on Saturday; "Ya no" files it in Archived.
export function IdeaReview({ source, onOpen, onStart, onChanged }: Props) {
  const t = useTranslations("Ideas");
  const [state, setState] = useState<State>({ status: "closed", failed: false });
  const headingId = useId();
  // Each idea, and the end, take the focus: the buttons the person just used are gone or mean another idea.
  const focusTarget = useRef<HTMLDivElement>(null);
  const position = state.status === "reviewing" ? state.index : state.status;

  useEffect(() => {
    if (typeof position === "number" || position === "empty" || position === "finished") focusTarget.current?.focus();
  }, [position]);

  async function open() {
    onOpen?.();
    setState({ status: "loading" });
    try {
      const { docs } = parseDocs(await source.load());
      const tz = docs.profile_rules?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
      const ideas = reviewRound(docs.parking_lot?.ideas ?? [], localNow(new Date(), tz).date);
      setState(ideas.length > 0 ? { status: "reviewing", ideas, index: 0, later: 0, busy: false, note: null } : { status: "empty" });
    } catch {
      setState({ status: "closed", failed: true });
    }
  }

  async function choose(action: IdeaAction) {
    if (state.status !== "reviewing" || state.busy) return;
    const idea = state.ideas[state.index];
    setState({ ...state, busy: true });
    const outcome = await source.reviewIdea(idea.id, action);
    // "gone": deleted from another tab meanwhile; there's nothing left to decide about it.
    if (outcome !== "ok" && outcome !== "gone") return setState({ ...state, busy: false, note: "notSaved" });
    onChanged?.();
    if (action === "start") return onStart({ id: idea.id, text: idea.text });
    const saved = outcome === "ok";
    const later = state.later + (saved && action === "later" ? 1 : 0);
    const index = state.index + 1;
    if (index >= state.ideas.length) return setState({ status: "finished", later });
    setState({ ...state, index, later, busy: false, note: saved ? (action === "later" ? "later" : "archived") : null });
  }

  if (state.status === "closed" || state.status === "loading") {
    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => void open()}
          aria-disabled={state.status === "loading"}
          aria-busy={state.status === "loading"}
          className="min-h-11 self-start rounded-xl border px-5 py-3 text-lg"
        >
          {t("open")}
        </button>
        <p role="status" aria-live="polite" className="text-base">
          {state.status === "closed" && state.failed ? t("failed") : null}
        </p>
      </div>
    );
  }

  if (state.status !== "reviewing") {
    return (
      <div ref={focusTarget} tabIndex={-1} role="status" className="text-lg">
        {state.status === "finished" ? t("finished", { later: state.later }) : t("empty")}
      </div>
    );
  }

  const idea = state.ideas[state.index];
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6 rounded-2xl border p-5">
      {/* What happened to the last idea is read first, with the next one, when the focus lands here. */}
      <div ref={focusTarget} tabIndex={-1} className="flex flex-col gap-2">
        {state.note === "later" || state.note === "archived" ? <p className="text-base">{t(`notes.${state.note}`)}</p> : null}
        <h3 id={headingId} className="text-base">
          {t("heading")} <span className="sr-only">({t("position", { n: state.index + 1, total: state.ideas.length })})</span>
        </h3>
        {/* How close the end is, without a number to count down. */}
        <p aria-hidden="true" className="flex gap-2">
          {state.ideas.map((other, n) => (
            <span key={other.id} className={`h-2.5 w-2.5 rounded-full ${n <= state.index ? "bg-accent" : "border border-accent"}`} />
          ))}
        </p>
        <p className="py-2 text-2xl break-words">{idea.text}</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => void choose("start")}
          aria-disabled={state.busy}
          aria-busy={state.busy}
          className="min-h-11 rounded-xl bg-accent px-5 py-3 text-lg text-on-accent aria-disabled:opacity-60"
        >
          {t("start")}
        </button>
        <button type="button" onClick={() => void choose("later")} aria-disabled={state.busy} className="min-h-11 rounded-xl border px-5 py-3 text-lg aria-disabled:opacity-60">
          {t("later")}
        </button>
        <button type="button" onClick={() => void choose("archive")} aria-disabled={state.busy} className="min-h-11 min-w-11 py-2 text-lg underline aria-disabled:opacity-60">
          {t("archive")}
        </button>
      </div>
      <p className="text-base">{t("help")}</p>
      {/* Always mounted, so screen readers announce what lands in it. The focus stays on the buttons. */}
      <p role="status" aria-live="polite" className="text-base empty:-mt-6">
        {state.note === "notSaved" ? t("notes.notSaved") : null}
      </p>
    </section>
  );
}
