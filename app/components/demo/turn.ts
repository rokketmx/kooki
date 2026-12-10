"use client";

import { pickScripted, playScripted, readDemoAnswer, scriptedFile, type DemoTurn } from "@/lib/demo/scripted";
import { localNow } from "@/lib/time";
import { agendaFor } from "@/lib/turn-result";
import scriptedJson from "@/public/demo/scripted.json";
import type { SendTurn, TurnOutcome } from "../capture/Capture";
import type { DemoSource } from "./source";

// A demo turn (ARCHITECTURE §6): the documents of Alex go to /api/demo/turn and what comes back is
// stored in this browser. Whenever the server says "scripted", is slow or can't be reached, a scripted
// reply plays here instead, with the same rules. The demo never shows an error.

// Bundled rather than fetched, so the scripted replies work offline too.
const SCRIPTED = scriptedFile.parse(scriptedJson);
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
      };
    } catch {
      // Only when this browser can't read its own demo (the seed couldn't load): the text stays in the box.
      return { status: "error", key: "unavailable" };
    }
  };
}
