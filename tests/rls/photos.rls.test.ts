// public.photos: the owner reads their rows; only server code (as the table owner) inserts or deletes,
// so nobody can fill the table or drop a row its S3 object still needs. Seeded through `local db query`.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedPhoto } from "../local-sql";
import { anonClient, deleteUsers, makeUser, type TestUser } from "./users";

let a: TestUser;
let b: TestUser;
const anon = anonClient();
const PHOTO = randomUUID();

beforeAll(async () => {
  [a, b] = await Promise.all([makeUser("photos-a"), makeUser("photos-b")]);
  seedPhoto(a.id, PHOTO);
});

afterAll(() => deleteUsers([a, b]));

describe("photos RLS", () => {
  it("lets the owner read their row", async () => {
    const { data, error } = await a.client.from("photos").select("id, user_id");
    expect(error).toBeNull();
    expect(data).toEqual([{ id: PHOTO, user_id: a.id }]);
  });

  it("hides it from another user", async () => {
    const { data } = await b.client.from("photos").select("id").eq("id", PHOTO);
    expect(data).toEqual([]);
  });

  it("lets nobody insert or delete through the Data API, not even the owner", async () => {
    const inserted = await a.client.from("photos").insert({ id: randomUUID(), user_id: a.id });
    expect(inserted.error?.code).toBe("42501");
    const deleted = await a.client.from("photos").delete().eq("id", PHOTO);
    expect(deleted.error?.code).toBe("42501");
    const { data } = await a.client.from("photos").select("id");
    expect(data).toEqual([{ id: PHOTO }]);
  });

  it("gives signed-out callers nothing", async () => {
    const { data, error } = await anon.from("photos").select("id");
    expect(data ?? []).toEqual([]);
    expect(error?.code).toBe("42501");
  });
});
