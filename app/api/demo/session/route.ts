import { clientIp } from "@/lib/auth/client-ip";
import { DEMO_COOKIE, DEMO_SESSION_SECONDS, demoCookie, openSession, readSession, signSession } from "@/lib/demo/session";
import { answer, crossSite } from "@/lib/http/json-request";
import { log } from "@/lib/log";

// "Try the demo" (ARCHITECTURE §6): a 24 h session the demo's turns count against. No account, no
// captcha. The browser treats any answer but 200 as "no live turns": the demo carries on with its
// scripted replies, never with an error.
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });
  try {
    if (readSession(demoCookie(request))) return answer(200, { ok: true });
    const id = await openSession(clientIp(request.headers));
    if (!id) return answer(429, { error: "too_many_sessions" });
    const response = answer(200, { ok: true });
    response.headers.append(
      "set-cookie",
      `${DEMO_COOKIE}=${signSession(id)}; Path=/api/demo; Max-Age=${DEMO_SESSION_SECONDS}; HttpOnly; Secure; SameSite=Strict`,
    );
    return response;
  } catch (error) {
    log.error("demo.session_failed", { error });
    return answer(503, { error: "unavailable" });
  }
}
