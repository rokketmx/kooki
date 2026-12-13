import { z } from "zod";
import { answer, requireUser } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { photoCutoff } from "@/lib/photos/retention";
import { photoUrl } from "@/lib/photos/store";

// "Mi memoria" → Ver foto: sends the person to a 5-minute link for one of their own photos. Ownership
// is checked by reading the row as them (row level security); the bucket itself stays private. A row
// past the retention may linger until the next insert, but its object is gone: that's a 404 too.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Params): Promise<Response> {
  // A link opened from kooki is same-origin; another site can't start it.
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site" || site === "same-site") return answer(403, { error: "forbidden" });
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) return answer(404, { error: "not_found" });

  const user = await requireUser("photo.read");
  if (user instanceof Response) return user;

  try {
    const { data, error } = await user.db
      .from("photos")
      .select("id")
      .eq("id", id.data)
      .gt("created_at", photoCutoff(new Date()))
      .maybeSingle();
    if (error) throw new Error(error.code);
    if (!data) return answer(404, { error: "not_found" });
    return new Response(null, {
      status: 302,
      headers: {
        location: await photoUrl(id.data),
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    log.error("photo.read_failed", { error });
    return answer(503, { error: "unavailable" });
  }
}
