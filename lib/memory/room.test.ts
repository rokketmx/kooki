import { describe, expect, it } from "vitest";
import { planUpdates, type ApplyContext } from "./apply";
import type { DocData } from "./schema";
import { DOC_BYTES, makeRoom, storedBytes } from "./room";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ctx = {
  at: new Date("2026-12-15T18:00:00Z"),
  now: { date: "2026-12-15", minutes: 12 * 60, weekday: 2 },
  source: "text",
  profile: { followup_hours: 36 },
  familyIds: new Set<string>(),
} as unknown as ApplyContext;
const plan = (doc: "parking_lot" | "followups", data: Record<string, unknown>) => planUpdates([{ doc, op: "add", data }]).planned[0];
const idea = (n: number, length = 270) => ({ id: ID(n), text: `${n} ${"á".repeat(length)}`, created_at: "2026-12-01T12:00:00.000Z", review_on: "2026-12-19" });

describe("storedBytes", () => {
  it("counts what Postgres stores: a space after each colon and comma, accents as two bytes", () => {
    expect(storedBytes({ a: 1, b: [1, 2], c: "á" })).toBe('{"a": 1, "b": [1, 2], "c": "á"}'.length + 1);
    expect(storedBytes({ ideas: [] })).toBe('{"ideas": []}'.length);
  });
});

describe("makeRoom", () => {
  it("does nothing while the document has room", () => {
    expect(makeRoom(plan("parking_lot", { text: "otra idea" }), { ideas: [idea(1)] }, ctx)).toEqual([]);
  });

  it("files the oldest ideas in Archived, only as many as the new one needs", () => {
    const ideas = Array.from({ length: 6 }, (_, n) => idea(n + 1));
    const full = { ideas };
    expect(storedBytes(full)).toBeLessThanOrEqual(DOC_BYTES);
    const room = makeRoom(plan("parking_lot", { text: "x".repeat(280) }), full, ctx);
    expect(room).toEqual([ID(1)]);
  });

  it("files closed follow-ups before the open ones", () => {
    const item = (n: number, status: DocData["followups"]["items"][number]["status"]) => ({
      id: ID(n),
      topic: `${n} ${"tema largo ".repeat(6)}`.slice(0, 80),
      contact: null,
      status,
      created_at: "2026-12-01T12:00:00.000Z",
      next_check_at: "2026-12-03T12:00:00.000Z",
    });
    const items: ReturnType<typeof item>[] = [];
    // As many as fit, with one closed among them.
    for (let n = 1; storedBytes({ items: [...items, item(n, "waiting_reply")] }) <= DOC_BYTES - 60; n++) items.push(item(n, n === 6 ? "done" : "waiting_reply"));
    const room = makeRoom(plan("followups", { topic: "Contrato con Paco y la propuesta de diseño de enero" }), { items }, ctx);
    expect(room[0]).toBe(ID(6));
  });

  it("leaves documents that don't only grow alone", () => {
    expect(makeRoom(planUpdates([{ doc: "groceries", op: "add", data: { name: "Pan" } }]).planned[0], { items: [] }, ctx)).toEqual([]);
  });
});
