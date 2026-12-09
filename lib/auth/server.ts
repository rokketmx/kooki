import { createServerAuth } from "@aws-amplifygen3/auth-js/server";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { cookies } from "next/headers";
import { requireEnv } from "@/lib/env";

export type UserBackend = ReturnType<typeof createClient>;

// The signed-in person behind this request, and a Data API client that acts as them: row level
// security applies, so a route can't reach anyone else's rows even by mistake (no service_role).
// Route handlers only. Null when the request carries no live session.
export async function signedInUser(): Promise<{ userId: string; db: UserBackend } | null> {
  const url = requireEnv("AMPLIFY_BACKEND_URL");
  const publishableKey = requireEnv("AMPLIFY_BACKEND_PUBLISHABLE_KEY");
  const jar = await cookies();
  // Same backend URL as the browser client (lib/backend/browser.ts): the session cookie is named after it.
  const auth = createServerAuth({
    baseUrl: `${url}/auth`,
    publishableKey,
    cookies: jar,
    // A read can extend or end the session; write that back onto this response.
    setCookies: (list) => list.forEach(({ name, value, options }) => jar.set(name, value, options)),
  });
  const { data } = await auth.getSession();
  const session = data.session;
  if (!session) return null;
  const db = createClient(url, publishableKey, { webTokenProvider: () => session.access_token });
  return { userId: session.user.id, db };
}
