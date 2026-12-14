// public.push_subscriptions: only the server touches it (lib/push/store.ts, as the table owner). Through
// the Data API nobody reads a device's keys, not even their own, nor plants or drops a subscription.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedPushSubscription } from "../local-sql";
import { anonClient, deleteUsers, makeUser, type TestUser } from "./users";

let a: TestUser;
const anon = anonClient();

beforeAll(async () => {
  a = await makeUser("push");
  seedPushSubscription(a.id);
});

afterAll(() => deleteUsers([a]));

describe.each([
  ["owner", () => a.client],
  ["signed out", () => anon],
])("push_subscriptions RLS (%s)", (_label, client) => {
  it("doesn't let anyone read subscriptions", async () => {
    const { data, error } = await client().from("push_subscriptions").select("*");
    expect(data ?? []).toEqual([]);
    expect(error?.code).toBe("42501");
  });

  it("doesn't let anyone add, change or delete one", async () => {
    const row = { endpoint: "https://evil.example/x", user_id: a.id, p256dh: "p", auth: "a", locale: "en" };
    expect((await client().from("push_subscriptions").insert(row)).error?.code).toBe("42501");
    expect((await client().from("push_subscriptions").update({ locale: "en" }).eq("user_id", a.id)).error?.code).toBe("42501");
    expect((await client().from("push_subscriptions").delete().eq("user_id", a.id)).error?.code).toBe("42501");
  });
});
