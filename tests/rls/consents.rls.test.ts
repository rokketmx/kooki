// public.consents: the owner reads their row; nobody writes through the Data API, not even the owner.
// The row is seeded the way the server writes it (as the table owner), through `local db query`.
import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, deleteUsers, makeUser, type TestUser } from "./users";

let a: TestUser;
let b: TestUser;
const anon = anonClient();

function seedConsent(userId: string): void {
  if (!/^[A-Za-z0-9_-]+$/.test(userId)) throw new Error("unexpected user id shape");
  execFileSync(
    "aws",
    [
      "amplifygen3", "local", "db", "query",
      `insert into public.consents (user_id, adult_confirmed_at, sensitive_consent_at, privacy_version)
       values ('${userId}', now(), now(), '2026-12-v1')`,
    ],
    { stdio: "ignore" },
  );
}

beforeAll(async () => {
  [a, b] = await Promise.all([makeUser("a"), makeUser("b")]);
  seedConsent(a.id);
});

afterAll(() => deleteUsers([a, b]));

describe("consents RLS", () => {
  it("lets the owner read their own consent", async () => {
    const { data, error } = await a.client.from("consents").select("user_id, privacy_version");
    expect(error).toBeNull();
    expect(data).toEqual([{ user_id: a.id, privacy_version: "2026-12-v1" }]);
  });

  it("hides it from another user", async () => {
    const { data, error } = await b.client.from("consents").select("user_id").eq("user_id", a.id);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("doesn't let anyone stamp their own consent", async () => {
    const { error } = await b.client.from("consents").insert({
      user_id: b.id,
      adult_confirmed_at: "2020-01-01T00:00:00Z",
      sensitive_consent_at: "2020-01-01T00:00:00Z",
      privacy_version: "2026-12-v1",
    });
    expect(error?.code).toBe("42501");
  });

  it("doesn't let the owner change or delete it", async () => {
    const updated = await a.client.from("consents").update({ privacy_version: "forged" }).eq("user_id", a.id);
    expect(updated.error?.code).toBe("42501");
    const deleted = await a.client.from("consents").delete().eq("user_id", a.id);
    expect(deleted.error?.code).toBe("42501");
    const { data } = await a.client.from("consents").select("privacy_version");
    expect(data).toEqual([{ privacy_version: "2026-12-v1" }]);
  });

  it("gives signed-out callers nothing", async () => {
    const { data, error } = await anon.from("consents").select("user_id");
    expect(data ?? []).toEqual([]);
    expect(error?.code).toBe("42501");
  });
});
