"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import type { Step } from "@/lib/breakdown";
import { MAX_FREE_MINUTES } from "@/lib/schedule";

// What asking for smaller steps ends in, wherever it was sent (the account's /api/breakdown or the
// demo). "left": the page is going somewhere else (sign in again, finish onboarding).
export type BreakdownOutcome =
  | { status: "ok"; steps: Step[]; fits: boolean; freeMinutes: number }
  | { status: "error"; key: "dailyCap" | "unavailable" }
  | { status: "left" };
export type BreakDown = (title: string) => Promise<BreakdownOutcome>;

type State =
  | { status: "idle" }
  | { status: "busy" }
  | { status: "steps"; steps: Step[]; fits: boolean; freeMinutes: number; done: boolean[] }
  | { status: "error"; key: "dailyCap" | "unavailable" };

type Props = {
  title: string;
  breakDown: BreakDown;
  // Which steps are marked done, every time that changes (for breakdown_first_step_only).
  onProgress?: (done: readonly boolean[]) => void;
};

// "Hazlo más pequeño" (SPEC D3) under the Now Card's next action: 3 physical steps that fit in the free
// time, each with "Done". The steps live only on screen; nothing is written to memory.
export function Breakdown({ title, breakDown, onProgress }: Props) {
  const t = useTranslations("Capture.breakdown");
  const [state, setState] = useState<State>({ status: "idle" });
  const listId = useId();
  // The button goes away once the steps are in: focus lands on them instead of getting lost.
  const steps = useRef<HTMLDivElement>(null);
  const shown = state.status === "steps";

  useEffect(() => {
    if (shown) steps.current?.focus();
  }, [shown]);

  async function ask() {
    if (state.status === "busy") return;
    setState({ status: "busy" });
    const outcome = await breakDown(title);
    if (outcome.status === "left") return;
    if (outcome.status === "error") return setState(outcome);
    setState({ status: "steps", steps: outcome.steps, fits: outcome.fits, freeMinutes: outcome.freeMinutes, done: outcome.steps.map(() => false) });
  }

  function toggle(index: number) {
    if (state.status !== "steps") return;
    const done = state.done.map((value, n) => (n === index ? !value : value));
    setState({ ...state, done });
    onProgress?.(done);
  }

  if (state.status === "steps") {
    return (
      <div ref={steps} tabIndex={-1} role="group" aria-labelledby={listId} className="flex flex-col gap-3">
        <p id={listId} className="text-base">
          {/* The free minutes are already on the card, right above. */}
          {state.fits && state.freeMinutes < MAX_FREE_MINUTES ? t("fits") : t("intro")}
        </p>
        <ol aria-labelledby={listId} className="flex list-decimal flex-col gap-3 pl-6">
          {state.steps.map((step, index) => (
            <li key={index} className="text-lg">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>{t("step", { title: step.title, minutes: step.minutes })}</span>
                <button
                  type="button"
                  aria-pressed={state.done[index]}
                  aria-label={t("doneItem", { title: step.title })}
                  onClick={() => toggle(index)}
                  className={`min-h-11 rounded-xl border px-4 py-2 text-base ${state.done[index] ? "bg-accent text-on-accent" : ""}`}
                >
                  {t("done")}
                  {state.done[index] && <span aria-hidden="true"> ✓</span>}
                </button>
              </div>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => void ask()}
        aria-disabled={state.status === "busy"}
        aria-busy={state.status === "busy"}
        className="min-h-11 self-start rounded-xl border px-5 py-2 text-lg aria-busy:opacity-60"
      >
        {t("button")}
      </button>
      <p role="status" aria-live="polite" className="text-base">
        {state.status === "busy" ? t("busy") : state.status === "error" ? t(`errors.${state.key}`) : null}
      </p>
    </div>
  );
}
