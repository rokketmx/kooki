import { z } from "zod";
import { recordEvents } from "@/lib/events";
import { answer, crossSite, readJson, requireUser } from "@/lib/http/json-request";
import { refreshLearned } from "@/lib/learned-store";
import { log } from "@/lib/log";
import { loadConsentedDocs } from "@/lib/turn";
import { HINT_TYPES } from "@/lib/hint-types";

// The events the browser may report for "Lo que aprendí de ti" (ARCHITECTURE §12): opening kooki,
// opening it from the daily push, and taking a hint up or turning it down; the rest come from the
// server's own routes. Only the kind and the time are kept, never content. Same-origin JSON only. recordEvents keeps nothing without both
// consents, and takes one statement either way: a script past the cap costs a single short query.
// A capped, refused or lost event still answers 200: the screen doesn't wait on it.
// Opening kooki is also when "Lo que aprendí de ti" works itself out again, at most once a day
// (lib/learned-store.ts), when the opening was recorded; `learned: true` tells the screen to read it again
// for a new proposal.
export const dynamic = "force-dynamic";

const eventInput = z.discriminatedUnion("type", [
  z.strictObject({ type: z.enum(["app_open", "push_opened"]) }),
  z.strictObject({ type: z.enum(["hint_accepted", "hint_dismissed"]), hint: z.enum(HINT_TYPES) }),
]);

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });

  const user = await requireUser("events");
  if (user instanceof Response) return user;

  const parsed = eventInput.safeParse(await readJson(request, 256));
  if (!parsed.success) return answer(400, { error: "invalid_input" });

  const recorded = await recordEvents(user.userId, [parsed.data]);
  // Learning runs only when the opening was kept (at most one an hour, with both consents and not in fog
  // mode), so reloading kooki doesn't read the memory each time.
  if (parsed.data.type !== "app_open" || recorded === 0) return answer(200, { ok: true });
  try {
    const docs = await loadConsentedDocs(user.db);
    const learned = docs ? await refreshLearned(user.db, user.userId, docs, new Date()) : false;
    return answer(200, { ok: true, learned });
  } catch (error) {
    log.warn("events.learn_failed", { error });
    return answer(200, { ok: true, learned: false });
  }
}
