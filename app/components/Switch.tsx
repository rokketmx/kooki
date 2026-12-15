"use client";

import { useId } from "react";

// One on/off setting: the switch, what it does now (announced when it changes) and, if it couldn't be
// changed, a calm line saying so.
type Props = { on: boolean; busy: boolean; label: string; hint: string; failed: string | null; onToggle: () => void };

export function Switch({ on, busy, label, hint, failed, onToggle }: Props) {
  const hintId = useId();
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-describedby={hintId}
        aria-busy={busy}
        onClick={onToggle}
        className="flex min-h-11 items-center gap-3 self-start py-2 text-left text-lg"
      >
        <span aria-hidden="true" className={`flex h-7 w-12 shrink-0 items-center rounded-full border-2 p-0.5 ${on ? "justify-end border-accent bg-accent" : "justify-start"}`}>
          <span className={`h-5 w-5 rounded-full ${on ? "bg-on-accent" : "bg-foreground"}`} />
        </span>
        {label}
      </button>
      <p id={hintId} aria-live="polite" className="text-base">
        {hint}
      </p>
      <p role="status" aria-live="polite" className="text-base">
        {failed}
      </p>
    </div>
  );
}
