import { beforeEach, describe, expect, it, vi } from "vitest";

const signedInUser = vi.fn();
const writeDoc = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/memory/write", () => ({ writeDoc }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn: vi.fn() } }));

const { POST } = await import("./route");

const ROW_ID = "6f1c1b7e-0000-4000-8000-0000000000aa";
const ITEM_ID = "6f1c1b7e-0000-4000-8000-000000000001";
const IDEA = { id: ITEM_ID, text: "Una app", created_at: "2026-12-08T09:10:00-06:00", review_on: "2026-12-13" };

let row: unknown;
let readError: { code: string } | null;
let deleted: string[];
const db = {
  from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: readError }) }) }),
    delete: () => ({
      eq: async (_column: string, id: string) => {
        deleted.push(id);
        return { error: null };
      },
    }),
  }),
};

let written: unknown;
function writesAgainst(current: Record<string, unknown> | null) {
  writeDoc.mockImplementation(async (_db, _user, _doc, build) => {
    const next = build(current);
    if (typeof next === "string") return next;
    written = next;
    return "ok";
  });
}

function restore(id = ROW_ID, headers: Record<string, string> = {}) {
  return POST(new Request("http://localhost/x", { method: "POST", headers }), { params: Promise.resolve({ id }) });
}

describe("POST /api/memory/archive/:id/restore", () => {
  beforeEach(() => {
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db });
    writeDoc.mockReset();
    row = { doc: "parking_lot", place: "ideas", item: IDEA };
    readError = null;
    deleted = [];
    written = undefined;
  });

  it("puts the item back in its list and takes it off the archive", async () => {
    writesAgainst({ ideas: [] });
    const res = await restore();
    expect(res.status).toBe(200);
    expect(written).toEqual({ ideas: [IDEA] });
    expect(deleted).toEqual([ROW_ID]);
  });

  it("finishes a restore that ran before without duplicating the item", async () => {
    writesAgainst({ ideas: [IDEA] });
    expect((await restore()).status).toBe(200);
    expect(written).toBeUndefined();
    expect(deleted).toEqual([ROW_ID]);
  });

  it("restores into a document the person doesn't have anymore", async () => {
    row = { doc: "calendar_context", place: "events", item: { id: ITEM_ID, date: "2026-12-18", start: null, title: "Festival", kind: "school", source: "text" } };
    writesAgainst(null);
    expect((await restore()).status).toBe(200);
    expect(written).toMatchObject({ events: [{ id: ITEM_ID }], recurring: [] });
  });

  it("answers 400 and keeps the row when the item no longer fits the document", async () => {
    row = { doc: "parking_lot", place: "ideas", item: { id: ITEM_ID, text: "" } };
    writesAgainst({ ideas: [] });
    expect((await restore()).status).toBe(400);
    expect(deleted).toEqual([]);
  });

  it("answers 409 on a version clash and keeps the row", async () => {
    writeDoc.mockResolvedValue("conflict");
    expect((await restore()).status).toBe(409);
    expect(deleted).toEqual([]);
  });

  it("answers 404 for an id that isn't a uuid or a row that isn't there", async () => {
    expect((await restore("nope")).status).toBe(404);
    row = null;
    expect((await restore()).status).toBe(404);
  });

  it("refuses a row that isn't an archived item", async () => {
    row = { doc: "learned", place: "items", item: IDEA };
    expect((await restore()).status).toBe(400);
    expect(writeDoc).not.toHaveBeenCalled();
  });

  it("answers 503 when the archive can't be read", async () => {
    readError = { code: "08006" };
    expect((await restore()).status).toBe(503);
  });

  it("refuses cross-site and signed-out calls", async () => {
    expect((await restore(ROW_ID, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    signedInUser.mockResolvedValue(null);
    expect((await restore()).status).toBe(401);
  });
});
