// RLS checks for archive_docs through the Data API, as real users. Needs the local stack.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonClient, deleteUsers, makeUser, type TestUser } from "./users";

let a: TestUser;
let b: TestUser;
const anon = anonClient();
const ITEM = { id: "00000000-0000-4000-8000-000000000001", name: "Café" };
let rowId: string;

beforeAll(async () => {
  [a, b] = await Promise.all([makeUser("archive-a"), makeUser("archive-b")]);
  const { data, error } = await a.client
    .from("archive_docs")
    .insert({ doc: "groceries", place: "items", item: ITEM })
    .select("id")
    .single();
  if (error) throw new Error(`seed insert: ${error.code}`);
  rowId = (data as { id: string }).id;
});

afterAll(() => deleteUsers([a, b]));

describe("archive_docs RLS", () => {
  it("lets the owner read their row, with user_id and reason set by the database", async () => {
    const { data, error } = await a.client.from("archive_docs").select("user_id, doc, place, item, reason");
    expect(error).toBeNull();
    expect(data).toEqual([{ user_id: a.id, doc: "groceries", place: "items", item: ITEM, reason: "assistant" }]);
  });

  it("hides it from another user, who can't delete it either", async () => {
    const read = await b.client.from("archive_docs").select("id").eq("id", rowId);
    expect(read.data).toEqual([]);
    const deleted = await b.client.from("archive_docs").delete().eq("id", rowId).select();
    expect(deleted.data ?? []).toEqual([]);
    const { data } = await a.client.from("archive_docs").select("id");
    expect(data).toEqual([{ id: rowId }]);
  });

  it("refuses an insert in another user's name", async () => {
    const { error } = await b.client.from("archive_docs").insert({ user_id: a.id, doc: "groceries", place: "items", item: ITEM });
    expect(error).not.toBeNull();
  });

  it("has no update, not even for the owner", async () => {
    const { error } = await a.client.from("archive_docs").update({ item: { id: ITEM.id, name: "Té" } }).eq("id", rowId);
    expect(error?.code).toBe("42501");
  });

  it("gives signed-out callers nothing", async () => {
    const { data, error } = await anon.from("archive_docs").select("id");
    expect(data ?? []).toEqual([]);
    expect(error?.code).toBe("42501");
  });

  it.each([
    ["a doc that can't be archived", { doc: "learned", place: "items", item: ITEM }],
    ["an item without an id", { doc: "groceries", place: "items", item: { name: "Café" } }],
    ["a place that isn't a list or a day", { doc: "groceries", place: "../items", item: ITEM }],
    ["an item over 4 KB", { doc: "groceries", place: "items", item: { ...ITEM, name: "x".repeat(5000) } }],
    ["an unknown reason", { doc: "groceries", place: "items", item: ITEM, reason: "admin" }],
  ])("refuses %s", async (_case, row) => {
    const { error } = await a.client.from("archive_docs").insert(row);
    expect(error).not.toBeNull();
  });

  it("stops at 500 archived items per account", async () => {
    const rows = Array.from({ length: 500 }, (_, n) => ({
      doc: "groceries",
      place: "items",
      item: { id: `00000000-0000-4000-8000-${String(n + 2).padStart(12, "0")}`, name: "x" },
    }));
    expect((await b.client.from("archive_docs").insert(rows)).error).toBeNull();
    const over = await b.client.from("archive_docs").insert({ doc: "groceries", place: "items", item: ITEM });
    expect(over.error?.code).toBe("23514");
    const { count } = await b.client.from("archive_docs").select("id", { count: "exact", head: true });
    expect(count).toBe(500);
  });

  it("lets the owner delete it for good", async () => {
    const { data } = await a.client.from("archive_docs").delete().eq("id", rowId).select("id");
    expect(data).toEqual([{ id: rowId }]);
  });
});
