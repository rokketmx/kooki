"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import type { Step } from "@/lib/breakdown";
import { MAX_FREE_MINUTES } from "@/lib/schedule";
import { Companion } from "../Companion";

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
type Steps = Extract<State, { status: "steps" }>;

type Props = {
  title: string;
  breakDown: BreakDown;
  // Which steps are marked done, every time that changes (for breakdown_first_step_only).
  onProgress?: (done: readonly boolean[]) => void;
  // Every step is done: the card can ask whether the whole thing is.
  onFinished?: () => void;
  // The steps are on screen, asked for or brought back after a reload.
  onShown?: () => void;
  // The memory item the steps are for (the "Ahora" card's follow-up): with it, a reload keeps them.
  storeKey?: string;
};

// The steps of this tab, so a reload doesn't lose them: keyed by the item's id, never its words, and
// gone with the tab, on logging out and on deleting the account.
const STORE = "kooki.steps:";
function stored(key: string | undefined): Steps | null {
  if (!key) return null;
  try {
    const value = JSON.parse(sessionStorage.getItem(STORE + key) ?? "null") as Steps | null;
    return value?.status === "steps" && Array.isArray(value.steps) && value.done.length === value.steps.length ? value : null;
  } catch {
    return null;
  }
}
function store(key: string | undefined, state: Steps): void {
  if (!key) return;
  try {
    sessionStorage.setItem(STORE + key, JSON.stringify(state));
  } catch {
    // Private modes may refuse: the steps still work, they just don't outlive a reload.
  }
}
export function forgetSteps(key: string): void {
  try {
    sessionStorage.removeItem(STORE + key);
  } catch {
    // Nothing was stored.
  }
}
// Which parked idea the person started ("Empezar con esta"), so a reload (or Android closing the app in
// the background) brings the card back to it: its id only, under the same prefix, gone with the steps.
const STARTED = `${STORE}started`;
export function rememberStarted(id: string): void {
  try {
    sessionStorage.setItem(STARTED, id);
  } catch {
    // Private modes may refuse: the idea just doesn't outlive a reload.
  }
}
export function startedId(): string | null {
  try {
    return sessionStorage.getItem(STARTED);
  } catch {
    return null;
  }
}
export function forgetStarted(): void {
  try {
    sessionStorage.removeItem(STARTED);
  } catch {
    // Nothing was stored.
  }
}
export function clearSteps(): void {
  try {
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith(STORE))
      .forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Nothing was stored.
  }
}

// "Hazlo más pequeño" (SPEC D3) under the next action: 3 physical steps that fit in the free time, one
// at a time. "Hecho" brings the next one up; the ones done stay above, ticked, and a tap undoes them.
// After the last one the card says so, and onFinished lets it ask about the whole thing. The steps live
// only on screen (and in this tab); nothing is written to memory.
export function Breakdown({ title, breakDown, onProgress, onFinished, onShown, storeKey }: Props) {
  const t = useTranslations("Capture.breakdown");
  // Mounted per item (its key), on the client once memory is read: the steps of this tab come back.
  const [state, setState] = useState<State>(() => stored(storeKey) ?? { status: "idle" });
  const listId = useId();
  // Each new step, and the end, take the focus once the person taps: the button just tapped is gone.
  // Steps brought back after a reload leave the focus where it is.
  const focusTarget = useRef<HTMLParagraphElement>(null);
  const tapped = useRef(false);
  const current = state.status === "steps" ? state.done.indexOf(false) : null;

  // Steps brought back already finished: the card asks about the whole thing again.
  const restoredDone = useRef(state.status === "steps" && state.done.every(Boolean));
  useEffect(() => {
    if (restoredDone.current) onFinished?.();
    restoredDone.current = false;
  }, [onFinished]);

  useEffect(() => {
    if (current !== null && tapped.current) focusTarget.current?.focus();
  }, [current]);

  const shown = state.status === "steps";
  useEffect(() => {
    if (shown) onShown?.();
  }, [shown, onShown]);

  async function ask() {
    if (state.status === "busy") return;
    setState({ status: "busy" });
    const outcome = await breakDown(title);
    if (outcome.status === "left") return;
    if (outcome.status === "error") return setState(outcome);
    const next: Steps = { status: "steps", steps: outcome.steps, fits: outcome.fits, freeMinutes: outcome.freeMinutes, done: outcome.steps.map(() => false) };
    store(storeKey, next);
    tapped.current = true;
    setState(next);
  }

  function toggle(index: number) {
    if (state.status !== "steps") return;
    const next = { ...state, done: state.done.map((value, n) => (n === index ? !value : value)) };
    store(storeKey, next);
    tapped.current = true;
    setState(next);
    onProgress?.(next.done);
    if (next.done.every(Boolean)) onFinished?.();
  }

  if (state.status === "steps") {
    const step = current !== null && current >= 0 ? state.steps[current] : null;
    return (
      <div role="group" aria-labelledby={listId} className="flex flex-col gap-3">
        {/* Smaller is less friction, not giving up: the companion stays calm next to the steps. */}
        <p id={listId} className="flex items-center gap-2 text-base">
          <Companion mood="calm" />
          <span>{state.fits && state.freeMinutes < MAX_FREE_MINUTES ? t("fits", { minutes: state.freeMinutes }) : t("intro")}</span>
        </p>
        {state.done.some(Boolean) && (
          <ul role="list" className="flex flex-col gap-1">
            {state.steps.map((done, index) =>
              state.done[index] ? (
                <li key={index}>
                  <button
                    type="button"
                    aria-pressed="true"
                    aria-label={t("undoItem", { title: done.title })}
                    onClick={() => toggle(index)}
                    className="min-h-11 py-2 text-left text-base"
                  >
                    <span aria-hidden="true" className="font-bold text-accent">
                      ✓{" "}
                    </span>
                    {done.title}
                  </button>
                </li>
              ) : null,
            )}
          </ul>
        )}
        {step ? (
          <div className="flex flex-col gap-2">
            <p ref={focusTarget} tabIndex={-1} className="text-xl font-bold">
              <span className="block text-base font-normal">{t("progress", { n: current! + 1, total: state.steps.length })}</span>
              {t("step", { title: step.title, minutes: step.minutes })}
            </p>
            <button
              type="button"
              aria-label={t("doneItem", { title: step.title })}
              onClick={() => toggle(current!)}
              className="min-h-11 self-start rounded-xl bg-accent px-5 py-2 text-lg text-on-accent"
            >
              {t("done")}
            </button>
          </div>
        ) : (
          <p ref={focusTarget} tabIndex={-1} className="text-lg font-bold">
            <span aria-hidden="true" className="text-accent">
              ✓{" "}
            </span>
            {t("finished", { total: state.steps.length })}
          </p>
        )}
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
