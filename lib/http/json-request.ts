import { signedInUser } from "@/lib/auth/server";
import { log } from "@/lib/log";
import type { WriteResult } from "@/lib/memory/write";

// Shared by the /api/* routes that change a person's data or account.

const NO_STORE = { "cache-control": "no-store" };

export function answer(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

// A fetch the browser says came from another site (or another origin of this one).
export function foreignSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return site !== null && site !== "same-origin";
}

// These routes don't lean on SameSite=Lax alone: they take only JSON (a cross-site form can't send
// that without a CORS preflight, which fails) and only same-origin fetches.
export function crossSite(request: Request): boolean {
  if (foreignSite(request)) return true;
  return !request.headers.get("content-type")?.toLowerCase().startsWith("application/json");
}

// The body as JSON, or null when it's over maxBytes or not JSON. A declared length over the limit is
// refused before the body is read.
export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) return null;
  const text = await request.text().catch(() => "");
  if (new TextEncoder().encode(text).length > maxBytes) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

type User = NonNullable<Awaited<ReturnType<typeof signedInUser>>>;

// The signed-in person, or the response to send instead (401 without a session, 503 when the
// backend can't be reached). `event` names the route in the log.
export async function requireUser(event: string): Promise<User | Response> {
  try {
    return (await signedInUser()) ?? answer(401, { error: "signed_out" });
  } catch (error) {
    log.error(`${event}.session_unavailable`, { error });
    return answer(503, { error: "unavailable" });
  }
}

// How a memory write ends up for the browser: 409 lets it reload and try again; 404 means the item
// is already gone (deleted on another device), so the screen can just drop it.
export function writeAnswer(result: WriteResult, event: string): Response {
  if (result === "ok") return answer(200, { ok: true });
  if (result === "conflict") return answer(409, { error: "conflict" });
  if (result === "missing") return answer(404, { error: "not_found" });
  if (result === "invalid") return answer(400, { error: "invalid_input" });
  log.error(`${event}.write_failed`);
  return answer(503, { error: "unavailable" });
}
