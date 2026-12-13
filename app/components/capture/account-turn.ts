"use client";

import { useRouter } from "@/i18n/navigation";
import { NO_AGENDA, type Agenda, type Reply } from "@/lib/turn-result";
import type { SendTurn, TurnOutcome } from "./Capture";

// A signed-in turn: POST /api/turn, and what each answer means for the box (flow C).
export function useAccountTurn(): SendTurn {
  const router = useRouter();
  return async ({ text, photo, hint }): Promise<TurnOutcome> => {
    try {
      const response = await fetch("/api/turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, ...(photo && { photo }), ...(hint && { hint }) }),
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
