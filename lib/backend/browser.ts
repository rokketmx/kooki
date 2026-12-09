"use client";

import { createClient } from "@aws-amplifygen3/backend-client-js";

let client: ReturnType<typeof createClient> | undefined;

// One backend client per page, created on first use from browser code only (effects and handlers).
// sessionStore 'cookie' keeps the session where /api/* route handlers can read it (createServerAuth).
export function backend() {
  client ??= createClient(
    process.env.AMPLIFY_BACKEND_URL!,
    process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!,
    { auth: { sessionStore: "cookie" } },
  );
  return client;
}
