import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { requireEnv } from "@/lib/env";

// service_role over the backend's auth (SigV4 as the environment's role, no key). Server-only.
export function authAdmin() {
  return createServerAdmin({ baseUrl: `${requireEnv("AMPLIFY_BACKEND_URL")}/auth` });
}
