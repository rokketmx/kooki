"use client";

import { useRouter } from "@/i18n/navigation";
import { NO_AGENDA, type Agenda, type Reply } from "@/lib/turn-result";
import type { Step } from "@/lib/breakdown";
import type { BreakDown, BreakdownOutcome } from "./Breakdown";
import type { SendTurn, TurnOutcome } from "./Capture";
import { keepForLater, type SendWaiting } from "./outbox";

function postTurn(input: Record<string, unknown>): Promise<Response> {
  return fetch("/api/turn", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

// A signed-in turn: POST /api/turn, and what each answer means for the box (flow C). Text that can't get
// there (no connection, or the backend isn't answering) waits on this phone for its account; a photo
// stays in the box.
export function useAccountTurn(userId: string | null): SendTurn {
  const router = useRouter();
  return async ({ text, photo, hint, firstStepOnly, shared, voice }): Promise<TurnOutcome> => {
    const keep = () => !!userId && !!text && keepForLater(userId, { text, ...(shared ? { from: "shared" } : voice && { from: "voice" }) });
    const unreachable = (): TurnOutcome => (!photo && keep() ? { status: "queued" } : { status: "error", key: "unavailable" });
    try {
      const response = await postTurn({
        text,
        ...(userId && { account: userId }),
        ...(photo && { photo }),
        ...(hint && { hint }),
        ...(firstStepOnly && { first_step_only: true }),
        ...(shared && { shared: true }),
        ...(voice && { voice: true }),
      });
      const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (response.status === 403 && body.error === "consent_required") {
        router.replace("/app/onboarding");
        return { status: "left" };
      }
      // The session ended, or someone else logged in from another tab: the text waits on this phone and
      // goes out once they're back in. If it can't wait here, it stays in the box.
      if (response.status === 401 || response.status === 409) {
        if (text && !keep()) return { status: "error", key: "unavailable" };
        router.replace("/login");
        return { status: "left" };
      }
      if (response.status === 503) return unreachable();
      if (response.status === 429) return { status: "error", key: body.error === "photo_cap" ? "photoCap" : "dailyCap" };
      if (response.status === 400) return { status: "error", key: body.error === "invalid_photo" ? "invalidPhoto" : "invalid" };
      if (!response.ok) return { status: "error", key: "unavailable" };
      if (body.mode === "parked") {
        const parked = body.parked === true;
        const photoUnread = body.photo_unread === true;
        // Nothing kept anywhere: leave the box as it is.
        if (!parked && !photoUnread) return { status: "error", key: "unavailable" };
        return { status: "parked", parked, photoUnread };
      }
      return {
        status: "answered",
        reply: body.reply as Reply,
        deadlines: (body.deadlines as Extract<TurnOutcome, { status: "answered" }>["deadlines"] | undefined) ?? [],
        agenda: (body.agenda as Agenda | undefined) ?? NO_AGENDA,
        freeMinutes: body.free_minutes as number,
        unsaved: body.unsaved as number,
        archived: body.archived as number,
        ideas: Array.isArray(body.saved) && body.saved.includes("parking_lot"),
        // Only when all of it was filed: "partly saved" and "I've got it" would contradict each other.
        kept: Array.isArray(body.saved) && body.saved.length > 0 && body.unsaved === 0,
      };
    } catch {
      return unreachable();
    }
  };
}

// A capture that waited on this phone: filed under the moment it was written, and only into the account
// that wrote it. Nothing is asked back.
export const sendWaitingCapture: SendWaiting = async (userId, { text, from, captured_at }) => {
  try {
    const response = await postTurn({ text, captured_at, account: userId, ...(from && { [from]: true }) });
    if (!response.ok) return "stopped";
    const body = (await response.json()) as Record<string, unknown>;
    if (body.mode === "parked") return body.parked === true ? "kept" : "stopped";
    return typeof body.unsaved === "number" && body.unsaved > 0 ? "partly" : "kept";
  } catch {
    return "stopped";
  }
};

// "Hazlo más pequeño" for an account: POST /api/breakdown. It spends a turn of the daily cap.
export function useAccountBreakdown(): BreakDown {
  const router = useRouter();
  return async (title): Promise<BreakdownOutcome> => {
    try {
      const response = await fetch("/api/breakdown", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (response.status === 403 && body.error === "consent_required") {
        router.replace("/app/onboarding");
        return { status: "left" };
      }
      if (response.status === 401) {
        router.replace("/login");
        return { status: "left" };
      }
      if (response.status === 429) return { status: "error", key: "dailyCap" };
      if (!response.ok || !Array.isArray(body.steps)) return { status: "error", key: "unavailable" };
      return { status: "ok", steps: body.steps as Step[], fits: body.fits === true, freeMinutes: body.free_minutes as number };
    } catch {
      return { status: "error", key: "unavailable" };
    }
  };
}
