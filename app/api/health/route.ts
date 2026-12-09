import { pingDatabase } from "@/lib/db/ping";
import { log } from "@/lib/log";

// Called daily by .github/workflows/keepalive.yml so the Basic-plan backend is never idle 7 days.
export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };

export async function GET(): Promise<Response> {
  try {
    await pingDatabase();
    return Response.json({ status: "ok" }, { headers: NO_STORE });
  } catch (error) {
    log.error("health.database_unreachable", { error });
    return Response.json({ status: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}
