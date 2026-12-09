// RLS checks through the Data API, as real users (SQL as amplify_admin would bypass RLS).
// Needs the local stack: `aws amplifygen3 local run`, then `npm run test:rls`.
import { randomUUID } from "node:crypto";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = "http://localhost:3001";
const KEY = "hpk_v1.local";
const PASSWORD = "rls-test-password";

const admin = createServerAdmin({ baseUrl: `${URL}/auth` });
type Client = ReturnType<typeof createClient>;
type TestUser = { id: string; client: Client };

async function makeUser(label: string): Promise<TestUser> {
  const email = `rls-${label}-${randomUUID()}@kooki.invalid`;
  const created = await admin.createUser({ email, password: PASSWORD, name: "kooki" });
  if (!created.data.user) throw new Error(`createUser ${label}: ${created.error?.code}`);
  const client = createClient(URL, KEY);
  const { error } = await client.auth.signIn.email({ email, password: PASSWORD });
  if (error) throw new Error(`signIn ${label}: ${error.code}`);
  return { id: created.data.user.id, client };
}

let a: TestUser;
let b: TestUser;
const anon = createClient(URL, KEY);

beforeAll(async () => {
  [a, b] = await Promise.all([makeUser("a"), makeUser("b")]);
  const { error } = await a.client
    .from("memory_docs")
    .insert({ doc: "profile_rules", content: { name: "A" } });
  if (error) throw new Error(`seed insert: ${error.code}`);
});

// Deleting the users cascades to their memory_docs rows.
afterAll(async () => {
  await Promise.all([a, b].filter(Boolean).map((user) => admin.deleteUser({ userId: user.id })));
});

describe("memory_docs RLS", () => {
  it("lets the owner read their row, with user_id set by the database", async () => {
    const { data, error } = await a.client.from("memory_docs").select("user_id, doc, version");
    expect(error).toBeNull();
    expect(data).toEqual([{ user_id: a.id, doc: "profile_rules", version: 1 }]);
  });

  it("hides another user's rows from a read", async () => {
    const { data, error } = await b.client.from("memory_docs").select("doc").eq("user_id", a.id);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("doesn't let another user update or delete them", async () => {
    const updated = await b.client
      .from("memory_docs")
      .update({ content: { name: "B" } })
      .eq("user_id", a.id)
      .select();
    expect(updated.data ?? []).toEqual([]);
    const deleted = await b.client.from("memory_docs").delete().eq("user_id", a.id).select();
    expect(deleted.data ?? []).toEqual([]);
    const { data } = await a.client.from("memory_docs").select("content");
    expect(data).toEqual([{ content: { name: "A" } }]);
  });

  it("refuses an insert in another user's name", async () => {
    const { error } = await b.client
      .from("memory_docs")
      .insert({ user_id: a.id, doc: "groceries", content: {} });
    expect(error).not.toBeNull();
  });

  it("refuses moving a row to another owner", async () => {
    const { error } = await a.client
      .from("memory_docs")
      .update({ user_id: b.id })
      .eq("doc", "profile_rules");
    expect(error).not.toBeNull();
  });

  it("gives signed-out callers nothing", async () => {
    const { data, error } = await anon.from("memory_docs").select("doc");
    expect(data ?? []).toEqual([]);
    expect(error?.code).toBe("42501");
  });

  it.each([
    ["an unknown doc", { doc: "diagnosis", content: {} }],
    ["content that isn't an object", { doc: "groceries", content: ["x"] }],
    ["content over 4 KB", { doc: "groceries", content: { note: "x".repeat(5000) } }],
  ])("refuses %s", async (_case, row) => {
    const { error } = await a.client.from("memory_docs").insert(row);
    expect(error).not.toBeNull();
  });
});

describe("signup_attempts", () => {
  it("is out of reach for signed-in and signed-out callers", async () => {
    const signedIn = await a.client.from("signup_attempts").select("ip_hmac");
    expect(signedIn.error?.code).toBe("42501");
    const signedOut = await anon.from("signup_attempts").select("ip_hmac");
    expect(signedOut.error?.code).toBe("42501");
  });
});
