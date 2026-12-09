// Admin tables and the metrics function, through the Data API as real users.
// Needs `aws amplifygen3 local run`, then `npm run test:rls`.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { grantAdmin, seedAudit } from "../local-sql";
import { anonClient, deleteUsers, makeUser, type TestUser } from "./users";

let admin: TestUser;
let person: TestUser;
const anon = anonClient();

beforeAll(async () => {
  [admin, person] = await Promise.all([makeUser("admin"), makeUser("person")]);
  grantAdmin(admin.id);
  seedAudit(admin.id);
  const { error } = await person.client.from("memory_docs").insert({ doc: "parking_lot", content: { ideas: [] } });
  if (error) throw new Error(`seed insert: ${error.code}`);
});

afterAll(() => deleteUsers([admin, person]));

describe("app_admins RLS", () => {
  it("tells an admin they are one, and nobody else anything", async () => {
    expect((await admin.client.from("app_admins").select("user_id")).data).toEqual([{ user_id: admin.id }]);
    expect((await person.client.from("app_admins").select("user_id")).data).toEqual([]);
  });

  it("doesn't let anyone make themselves an admin", async () => {
    const { error } = await person.client.from("app_admins").insert({ user_id: person.id });
    expect(error).not.toBeNull();
    expect((await person.client.from("app_admins").select("user_id")).data).toEqual([]);
  });
});

describe("admin_audit RLS", () => {
  it("is out of reach of the Data API, admins included", async () => {
    for (const client of [admin.client, person.client, anon]) {
      const { data, error } = await client.from("admin_audit").select("id");
      expect(data ?? []).toEqual([]);
      expect(error).not.toBeNull();
    }
  });
});

describe("admin_metrics()", () => {
  it("gives an admin counts only", async () => {
    const { data, error } = await admin.client.rpc("admin_metrics");
    expect(error).toBeNull();
    expect(Object.keys(data as object).sort()).toEqual([
      "active_7d",
      "demo_sessions_today",
      "demo_turns_cap",
      "demo_turns_today",
      "onboarded",
      "photos_stored",
      "signups_by_day",
      "turns_cap",
      "turns_today",
      "users_total",
    ]);
    for (const [key, value] of Object.entries(data as object)) {
      if (key !== "signups_by_day") expect(Number.isInteger(value), key).toBe(true);
    }
    const metrics = data as { users_total: number; active_7d: number; signups_by_day: { day: string; count: number }[] };
    expect(metrics.users_total).toBeGreaterThanOrEqual(2);
    expect(metrics.active_7d).toBeGreaterThanOrEqual(1);
    expect(Object.keys(metrics.signups_by_day[0]).sort()).toEqual(["count", "day"]);
  });

  it("refuses anyone else", async () => {
    expect((await person.client.rpc("admin_metrics")).error).not.toBeNull();
    expect((await anon.rpc("admin_metrics")).error).not.toBeNull();
  });
});
