// public.daily_usage and public.demo_sessions: only the server touches them (lib/quota.ts and
// lib/demo/session.ts, as the table owner). Through the Data API nobody can read the counts, reset them
// or make up a demo session.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedUsage } from "../local-sql";
import { anonClient, deleteUsers, makeUser, type TestUser } from "./users";

let a: TestUser;
const anon = anonClient();
const SESSION = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";

beforeAll(async () => {
  a = await makeUser("usage");
  seedUsage();
});

afterAll(() => deleteUsers([a]));

describe.each([
  ["signed in", () => a.client],
  ["signed out", () => anon],
])("usage counters RLS (%s)", (_label, client) => {
  it("doesn't let anyone read the global counts or the demo sessions", async () => {
    for (const table of ["daily_usage", "demo_sessions"]) {
      const { data, error } = await client().from(table).select("*");
      expect(data ?? []).toEqual([]);
      expect(error?.code).toBe("42501");
    }
  });

  it("doesn't let anyone reset a count or add a session", async () => {
    const usage = client().from("daily_usage");
    expect((await usage.update({ count: 0 }).eq("scope", "demo")).error?.code).toBe("42501");
    expect((await client().from("daily_usage").delete().eq("scope", "demo")).error?.code).toBe("42501");
    expect((await client().from("daily_usage").insert({ day: "2030-01-01", scope: "turn", count: 0 })).error?.code).toBe("42501");
    expect((await client().from("demo_sessions").update({ turns: 0 }).eq("id", SESSION)).error?.code).toBe("42501");
    expect((await client().from("demo_sessions").insert({ id: "00000000-0000-4000-8000-000000000009", ip_hmac: "x" })).error?.code).toBe("42501");
  });
});
