// public.app_settings: the daily caps. Out of reach of the Data API (admins included); lib/quota.ts reads
// them in the statement that takes a slot, and admin_metrics() shows them next to today's counts.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { takePhoto } from "@/lib/quota";
import { grantAdmin, setCap } from "../local-sql";
import { anonClient, deleteUsers, makeUser, type TestUser } from "./users";

let admin: TestUser;
let person: TestUser;
const anon = anonClient();

beforeAll(async () => {
  // lib/quota.ts connects as the server does; `local run` gives the dev server this variable.
  process.env.AMPLIFY_BACKEND_URL ??= "http://localhost:3001";
  [admin, person] = await Promise.all([makeUser("settings-admin"), makeUser("settings-person")]);
  grantAdmin(admin.id);
});

afterAll(async () => {
  setCap("user_daily_photo_cap", 20);
  setCap("demo_daily_turn_cap", 500);
  await deleteUsers([admin, person]);
});

describe("app_settings RLS", () => {
  it("can't be read, changed or added to through the Data API", async () => {
    for (const client of [admin.client, person.client, anon]) {
      const { data, error } = await client.from("app_settings").select("*");
      expect(data ?? []).toEqual([]);
      expect(error?.code).toBe("42501");
      expect((await client.from("app_settings").update({ value: 100000 }).eq("key", "demo_daily_turn_cap")).error?.code).toBe("42501");
      expect((await client.from("app_settings").insert({ key: "user_daily_turn_cap", value: 1 })).error?.code).toBe("42501");
    }
  });
});

describe("caps from app_settings", () => {
  it("admin_metrics() shows the cap as it is in the table", async () => {
    setCap("demo_daily_turn_cap", 7);
    const { data, error } = await admin.client.rpc("admin_metrics");
    expect(error).toBeNull();
    expect((data as { demo_turns_cap: number }).demo_turns_cap).toBe(7);
  });

  it("a changed cap applies to the next request, without a deploy", async () => {
    setCap("user_daily_photo_cap", 1);
    const day = new Date().toISOString().slice(0, 10);
    expect(await takePhoto(person.id, day)).toBe(true);
    expect(await takePhoto(person.id, day)).toBe(false);
    setCap("user_daily_photo_cap", 2);
    expect(await takePhoto(person.id, day)).toBe(true);
    // Each setCap is a docker exec into the local database: two of them don't fit in the default 5 s.
  }, 15_000);
});
