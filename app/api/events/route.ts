import { z } from "zod";
import { recordEvents } from "@/lib/events";
import { answer, crossSite, readJson, requireUser } from "@/lib/http/json-request";
import { HINT_TYPES } from "@/lib/proactive";

// The events the browser may report for "Lo que aprendí de ti" (ARCHITECTURE §12): opening kooki and
// taking a hint up or turning it down; the rest come from the server's own routes. Only the kind and the
// time are kept, never content. Same-origin JSON only. recordEvents keeps nothing without both
// consents, and takes one statement either way: a script past the cap costs a single short query.
// A capped, refused or lost event still answers 200: the screen doesn't wait on it.
export const dynamic = "force-dynamic";

const eventInput = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("app_open") }),
  z.strictObject({ type: z.enum(["hint_accepted", "hint_dismissed"]), hint: z.enum(HINT_TYPES) }),
]);

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });

  const user = await requireUser("events");
  if (user instanceof Response) return user;

  const parsed = eventInput.safeParse(await readJson(request, 256));
  if (!parsed.success) return answer(400, { error: "invalid_input" });

  await recordEvents(user.userId, [parsed.data]);
  return answer(200, { ok: true });
}
