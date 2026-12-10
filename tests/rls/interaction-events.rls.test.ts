// public.interaction_events: the owner reads their rows; only server code (as the table owner, with a
// daily cap) inserts, and nobody edits or deletes through the Data API. Seeded through `local db query`.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedEvent } from "../local-sql";
import { anonClient, deleteUsers, makeUser, type TestUser } from "./users";

let a: TestUser;
let b: TestUser;
const anon = anonClient();

beforeAll(async () => {
  [a, b] = await Promise.all([makeUser("events-a"), makeUser("events-b")]);
  seedEvent(a.id);
});

afterAll(() => deleteUsers([a, b]));

describe("interaction_events RLS", () => {
  it("lets the owner read their rows", async () => {
    const { data, error } = await a.client.from("interaction_events").select("user_id, type");
    expect(error).toBeNull();
    expect(data).toEqual([{ user_id: a.id, type: "capture" }]);
  });

  it("hides them from another user", async () => {
    const { data } = await b.client.from("interaction_events").select("id");
    expect(data).toEqual([]);
  });

  it("lets nobody insert, edit or delete through the Data API, not even the owner", async () => {
    const inserted = await a.client.from("interaction_events").insert({ user_id: a.id, type: "app_open" });
    expect(inserted.error?.code).toBe("42501");
    const updated = await a.client.from("interaction_events").update({ type: "app_open" }).eq("user_id", a.id);
    expect(updated.error?.code).toBe("42501");
    const deleted = await a.client.from("interaction_events").delete().eq("user_id", a.id);
    expect(deleted.error?.code).toBe("42501");
    const { data } = await a.client.from("interaction_events").select("type");
    expect(data).toEqual([{ type: "capture" }]);
  });

  it("gives signed-out callers nothing", async () => {
    const { data, error } = await anon.from("interaction_events").select("id");
    expect(data ?? []).toEqual([]);
    expect(error?.code).toBe("42501");
  });
});
