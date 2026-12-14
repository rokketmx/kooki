import type { HintType } from "@/lib/hint-types";

// Tells the server what happened, for "Lo que aprendí de ti" (POST /api/events): only the kind. Fire
// and forget: nothing on screen waits on it, and a lost event costs nothing.
type ClientEvent = { type: "hint_dismissed"; hint: HintType } | { type: "push_opened" };

export function reportEvent(event: ClientEvent): void {
  void fetch("/api/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(event),
    keepalive: true,
  }).catch(() => undefined);
}

// Opening kooki: the server may work out "Lo que aprendí de ti" again (at most once a day). Resolves
// true when it did, so the screen can read a new proposal; false on any failure.
export async function reportOpen(): Promise<boolean> {
  try {
    const response = await fetch("/api/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "app_open" }),
    });
    if (!response.ok) return false;
    return ((await response.json()) as { learned?: unknown }).learned === true;
  } catch {
    return false;
  }
}
