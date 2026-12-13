import type { HintType } from "@/lib/proactive";

// Tells the server what happened, for "Lo que aprendí de ti" (POST /api/events): only the kind. Fire
// and forget: nothing on screen waits on it, and a lost event costs nothing.
type ClientEvent = { type: "app_open" } | { type: "hint_dismissed"; hint: HintType };

export function reportEvent(event: ClientEvent): void {
  void fetch("/api/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(event),
    keepalive: true,
  }).catch(() => undefined);
}
