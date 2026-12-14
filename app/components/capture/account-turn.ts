"use client";

import { useRouter } from "@/i18n/navigation";
import { NO_AGENDA, type Agenda, type Reply } from "@/lib/turn-result";
import type { Step } from "@/lib/breakdown";
import type { BreakDown, BreakdownOutcome } from "./Breakdown";
import type { SendTurn, TurnOutcome } from "./Capture";

// A signed-in turn: POST /api/turn, and what each answer means for the box (flow C).
export function useAccountTurn(): SendTurn {
  const router = useRouter();
  return async ({ text, photo, hint, firstStepOnly, shared }): Promise<TurnOutcome> => {
    try {
      const response = await fetch("/api/turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, ...(photo && { photo }), ...(hint && { hint }), ...(firstStepOnly && { first_step_only: true }), ...(shared && { shared: true }) }),
      });
      const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (response.status === 403 && body.error === "consent_required") {
        router.replace("/app/onboarding");
        return { status: "left" };
      }
      // Session expired: sign in again (the text is lost only if they leave; the box keeps it until then).
      if (response.status === 401) {
        router.replace("/login");
        return { status: "left" };
      }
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
      };
    } catch {
      return { status: "error", key: "unavailable" };
    }
  };
}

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
