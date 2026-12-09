// The write path of "Mi memoria" (writeDoc, as the /api/memory routes call it) under RLS, with real
// users on the local stack: another person's document is invisible, so there is nothing to change.
// Needs `aws amplifygen3 local run`, then `npm run test:rls`.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UserBackend } from "@/lib/auth/server";
import { changeItem } from "@/lib/memory/docs";
import { writeDoc } from "@/lib/memory/write";
import { deleteUsers, makeUser, type TestUser } from "./users";

const IDEA = "6f1c1b7e-0000-4000-8000-000000000001";
const IDEAS = {
  ideas: [{ id: IDEA, text: "Una app", created_at: "2026-12-08T09:10:00Z", review_on: "2026-12-13" }],
};

let a: TestUser;
let b: TestUser;

beforeAll(async () => {
  [a, b] = await Promise.all([makeUser("wa"), makeUser("wb")]);
  const { error } = await a.client.from("memory_docs").insert({ doc: "parking_lot", content: IDEAS });
  if (error) throw new Error(`seed insert: ${error.code}`);
});

afterAll(() => deleteUsers([a, b]));

const removeIdea = (current: Record<string, unknown> | null) =>
  (current && changeItem("parking_lot", current, IDEA, () => null)) ?? ("missing" as const);

describe("writeDoc under RLS", () => {
  it("finds nothing when someone aims at another person's document, and changes nothing", async () => {
    expect(await writeDoc(b.client as UserBackend, a.id, "parking_lot", removeIdea)).toBe("missing");
    const { data } = await a.client.from("memory_docs").select("content, version").eq("doc", "parking_lot");
    expect(data).toEqual([{ content: IDEAS, version: 1 }]);
  });

  it("lets the owner delete their own item and bumps the version", async () => {
    expect(await writeDoc(a.client as UserBackend, a.id, "parking_lot", removeIdea)).toBe("ok");
    const { data } = await a.client.from("memory_docs").select("content, version").eq("doc", "parking_lot");
    expect(data).toEqual([{ content: { ideas: [] }, version: 2 }]);
  });
});
