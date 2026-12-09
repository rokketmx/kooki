// public.user_quota: only the server touches it (lib/quota.ts, as the table owner). Through the Data
// API nobody can read their count, reset it or grant themselves more turns.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedQuota } from "../local-sql";
import { anonClient, deleteUsers, makeUser, type TestUser } from "./users";

let a: TestUser;
const anon = anonClient();

beforeAll(async () => {
  a = await makeUser("quota");
  seedQuota(a.id);
});

afterAll(() => deleteUsers([a]));

describe("user_quota RLS", () => {
  it("doesn't let the owner read their own count", async () => {
    const { data, error } = await a.client.from("user_quota").select("turns");
    expect(data ?? []).toEqual([]);
    expect(error?.code).toBe("42501");
  });

  it("doesn't let the owner reset or add turns", async () => {
    const updated = await a.client.from("user_quota").update({ turns: 0 }).eq("user_id", a.id);
    expect(updated.error?.code).toBe("42501");
    const deleted = await a.client.from("user_quota").delete().eq("user_id", a.id);
    expect(deleted.error?.code).toBe("42501");
    const inserted = await a.client.from("user_quota").insert({ user_id: a.id, day: "2030-01-01", turns: 0 });
    expect(inserted.error?.code).toBe("42501");
  });

  it("gives signed-out callers nothing", async () => {
    const { data, error } = await anon.from("user_quota").select("turns");
    expect(data ?? []).toEqual([]);
    expect(error?.code).toBe("42501");
  });
});
