import { answer, requireUser } from "@/lib/http/json-request";
import { log } from "@/lib/log";

// "Mi memoria" → Exportar (USER-FLOWS F): every memory document, the archived items, the consent
// record and the interaction events (kind and time only) of the signed-in person, as a JSON download. Read as that person, so row level security applies.
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  // Another site can't read the file, but it shouldn't be able to start the download either.
  // "none" (the address typed by hand) still works.
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site" || site === "same-site") return answer(403, { error: "forbidden" });

  const user = await requireUser("export");
  if (user instanceof Response) return user;

  try {
    const [docs, archive, consent, events] = await Promise.all([
      user.db.from("memory_docs").select("doc, content, version, updated_at").order("doc"),
      user.db.from("archive_docs").select("doc, item, reason, archived_at").order("archived_at", { ascending: false }),
      user.db.from("consents").select("adult_confirmed_at, sensitive_consent_at, privacy_version").maybeSingle(),
      user.db.from("interaction_events").select("type, hint_type, at").order("at", { ascending: false }),
    ]);
    const failed = docs.error ?? archive.error ?? consent.error ?? events.error;
    if (failed) throw new Error(failed.code);

    const exportedAt = new Date().toISOString();
    const body = JSON.stringify({ app: "kooki", exported_at: exportedAt, consent: consent.data, memory: docs.data, archive: archive.data, events: events.data }, null, 2);
    return new Response(body, {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="kooki-memory-${exportedAt.slice(0, 10)}.json"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    log.error("export.read_failed", { error });
    return answer(503, { error: "unavailable" });
  }
}
