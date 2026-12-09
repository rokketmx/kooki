import { randomUUID } from "node:crypto";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";

// Shared by the RLS suites: real users on the local stack, each with their own Data API client.
const URL = "http://localhost:3001";
const KEY = "hpk_v1.local";
const PASSWORD = "rls-test-password";

const admin = createServerAdmin({ baseUrl: `${URL}/auth` });
type Client = ReturnType<typeof createClient>;
export type TestUser = { id: string; client: Client };

export function anonClient(): Client {
  return createClient(URL, KEY);
}

export async function makeUser(label: string): Promise<TestUser> {
  const email = `rls-${label}-${randomUUID()}@kooki.invalid`;
  const created = await admin.createUser({ email, password: PASSWORD, name: "kooki" });
  if (!created.data.user) throw new Error(`createUser ${label}: ${created.error?.code}`);
  const client = createClient(URL, KEY);
  const { error } = await client.auth.signIn.email({ email, password: PASSWORD });
  if (error) throw new Error(`signIn ${label}: ${error.code}`);
  return { id: created.data.user.id, client };
}

// Deleting the users cascades to their rows.
export async function deleteUsers(users: (TestUser | undefined)[]): Promise<void> {
  await Promise.all(users.filter((u): u is TestUser => !!u).map((u) => admin.deleteUser({ userId: u.id })));
}
