"use client";

import { fitSteps } from "@/lib/breakdown";
import { activeValue } from "@/lib/learning";
import { pickScripted, playScripted, readDemoAnswer, readDemoBreakdown, scriptedFile, scriptedSteps, type DemoTurn } from "@/lib/demo/scripted";
import { freeMinutes, todayEvents } from "@/lib/schedule";
import { localNow } from "@/lib/time";
import { agendaFor } from "@/lib/turn-result";
import breakdownJson from "@/public/demo/breakdown.json";
import scriptedJson from "@/public/demo/scripted.json";
import type { BreakDown, BreakdownOutcome } from "../capture/Breakdown";
import type { SendTurn, TurnOutcome } from "../capture/Capture";
import type { DemoSource } from "./source";

// A demo turn (ARCHITECTURE §6): the documents of Alex go to /api/demo/turn and what comes back is
// stored in this browser. Whenever the server says "scripted", is slow or can't be reached, a scripted
// reply plays here instead, with the same rules. The demo never shows an error.

// Bundled rather than fetched, so the scripted replies work offline too.
const SCRIPTED = scriptedFile.parse(scriptedJson);
const SCRIPTED_STEPS = scriptedSteps.parse(breakdownJson);
const TURN_TIMEOUT_MS = 8_000;
const SESSION_TIMEOUT_MS = 5_000;
const SESSION_RETRY_MS = 60_000;

// One session per visit, opened with the first turn: just looking at the demo costs nothing. "off":
// no more sessions for this address today, so the rest of the visit is scripted. After any other
// failure (offline, backend paused) it waits a minute before asking again, so a run of captures
// doesn't spend the address's few sessions.
let session: "none" | "open" | "off" = "none";
let retryAt = 0;

async function openSession(): Promise<void> {
  if (session !== "none" || Date.now() < retryAt) return;
  try {
    const response = await fetch("/api/demo/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(SESSION_TIMEOUT_MS),
    });
    if (response.ok) session = "open";
    else if (response.status === 429) session = "off";
    else retryAt = Date.now() + SESSION_RETRY_MS;
  } catch {
    retryAt = Date.now() + SESSION_RETRY_MS;
  }
}

async function askServer(input: { text: string; photo?: string }, docs: unknown): Promise<DemoTurn | null> {
  await openSession();
  if (session !== "open") return null;
  try {
    const response = await fetch("/api/demo/turn", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: input.text, ...(input.photo && { photo: input.photo }), docs }),
      signal: AbortSignal.timeout(TURN_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return readDemoAnswer(await response.json());
  } catch {
    return null;
  }
}

export function demoTurn(source: DemoSource, locale: string): SendTurn {
  const entries = locale === "en" ? SCRIPTED.en : SCRIPTED.es;
  return async ({ text, photo, sample }): Promise<TurnOutcome> => {
    try {
      const docs = await source.turnDocs();
      const turn =
        (await askServer({ text, photo }, docs)) ??
        playScripted(pickScripted(entries, { text, photo: !!photo, sample }), { text, photo: !!photo }, docs, new Date());
      await source.saveTurn(turn.docs, turn.archived);
      // Worked out here, from Alex's documents before and after the turn, whoever answered it.
      const agenda = agendaFor(docs, turn.docs, localNow(new Date(), docs.profile_rules?.tz ?? "UTC"));
      return {
        status: "answered",
        reply: turn.reply,
        deadlines: turn.deadlines,
        agenda,
        freeMinutes: turn.free_minutes,
        unsaved: 0,
        archived: turn.archived.length,
        ideas: "parking_lot" in turn.docs,
        kept: Object.keys(turn.docs).length > 0,
      };
    } catch {
      // Only when this browser can't read its own demo (the seed couldn't load): the text stays in the box.
      return { status: "error", key: "unavailable" };
    }
  };
}

// "Hazlo más pequeño" in the demo: /api/demo/breakdown with the free minutes worked out from Alex's
// documents, or the scripted steps fitted to the same minutes. The demo never shows an error.
export function demoBreakdown(source: DemoSource, locale: string): BreakDown {
  const steps = locale === "en" ? SCRIPTED_STEPS.en : SCRIPTED_STEPS.es;
  return async (title): Promise<BreakdownOutcome> => {
    let free = 0;
    let stepMinutes: number | undefined;
    try {
      const docs = await source.turnDocs();
      const now = localNow(new Date(), docs.profile_rules?.tz ?? "UTC");
      free = freeMinutes(todayEvents(docs.calendar_context, now), now);
      stepMinutes = activeValue(docs.learned, "step_minutes") ?? undefined;
    } catch {
      // The demo's documents couldn't be read: the steps come without a time to fit them in.
    }
    const answered = await askBreakdown({ title, free_minutes: free, locale, ...(stepMinutes && { step_minutes: stepMinutes }) });
    if (answered) return { status: "ok", ...answered };
    return { status: "ok", ...fitSteps(steps, free, stepMinutes), freeMinutes: free };
  };
}

async function askBreakdown(input: { title: string; free_minutes: number; locale: string; step_minutes?: number }) {
  await openSession();
  if (session !== "open") return null;
  try {
    const response = await fetch("/api/demo/breakdown", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(TURN_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return readDemoBreakdown(await response.json());
  } catch {
    return null;
  }
}
