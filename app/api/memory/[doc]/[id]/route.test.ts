import { beforeEach, describe, expect, it, vi } from "vitest";

const signedInUser = vi.fn();
const writeDoc = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/memory/write", () => ({ writeDoc }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), info: vi.fn() } }));

const { PATCH, DELETE } = await import("./route");

const A = "6f1c1b7e-0000-4000-8000-000000000001";
const B = "6f1c1b7e-0000-4000-8000-000000000002";
const AT = "2026-12-08T09:10:00-06:00";
const IDEAS = {
  ideas: [
    { id: A, text: "Una app", created_at: AT, review_on: "2026-12-13" },
    { id: B, text: "Un libro", created_at: AT, review_on: "2026-12-13" },
  ],
};

function writesAgainst(current: Record<string, unknown> | null) {
  let written: unknown;
  writeDoc.mockImplementation(async (_db, _user, _doc, build) => {
    const next = build(current);
    if (typeof next === "string") return next;
    written = next;
    return "ok";
  });
  return () => written;
}

const params = (doc: string, id: string) => ({ params: Promise.resolve({ doc, id }) });
const JSON_HEADERS = { "content-type": "application/json" };

function patch(doc: string, id: string, body: unknown, headers: Record<string, string> = JSON_HEADERS) {
  return PATCH(new Request("http://localhost/x", { method: "PATCH", headers, body: JSON.stringify(body) }), params(doc, id));
}

function remove(doc: string, id: string, headers: Record<string, string> = {}) {
  return DELETE(new Request("http://localhost/x", { method: "DELETE", headers }), params(doc, id));
}

describe("PATCH /api/memory/:doc/:id", () => {
  beforeEach(() => {
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db: {} });
    writeDoc.mockReset();
  });

  it("corrects an editable field of one item", async () => {
    const written = writesAgainst(IDEAS);
    expect((await patch("parking_lot", B, { changes: { text: "  Un cuento " } })).status).toBe(200);
    expect(written()).toEqual({ ideas: [IDEAS.ideas[0], { ...IDEAS.ideas[1], text: "Un cuento" }] });
  });

  it.each([
    ["a field that isn't editable", "parking_lot", A, { changes: { review_on: "2027-01-01" } }, 400],
    ["a value the schema refuses", "parking_lot", A, { changes: { text: "   " } }, 400],
    ["an unknown item", "parking_lot", "6f1c1b7e-0000-4000-8000-0000000000ff", { changes: { text: "x" } }, 404],
    ["an unknown document", "secrets", A, { changes: { text: "x" } }, 404],
    ["the profile (it has its own route)", "profile_rules", A, { changes: { text: "x" } }, 404],
    ["an id that isn't a UUID", "parking_lot", "1", { changes: { text: "x" } }, 404],
    ["learned (delete only)", "learned", A, { changes: {} }, 405],
  ])("refuses %s", async (_case, doc, id, body, status) => {
    writesAgainst(IDEAS);
    expect((await patch(doc, id, body)).status).toBe(status);
  });

  it("refuses a cross-site request before reading the session", async () => {
    const response = await patch("parking_lot", A, { changes: { text: "x" } }, { ...JSON_HEADERS, "sec-fetch-site": "cross-site" });
    expect(response.status).toBe(403);
    expect(signedInUser).not.toHaveBeenCalled();
  });

  it("is 401 without a session", async () => {
    signedInUser.mockResolvedValue(null);
    expect((await patch("parking_lot", A, { changes: { text: "x" } })).status).toBe(401);
  });
});

describe("DELETE /api/memory/:doc/:id", () => {
  beforeEach(() => {
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db: {} });
    writeDoc.mockReset();
  });

  it("removes one item and keeps the rest", async () => {
    const written = writesAgainst(IDEAS);
    expect((await remove("parking_lot", A)).status).toBe(200);
    expect(written()).toEqual({ ideas: [IDEAS.ideas[1]] });
  });

  it("is 404 when the item is already gone", async () => {
    writesAgainst({ ideas: [] });
    expect((await remove("parking_lot", A)).status).toBe(404);
  });

  it("refuses a cross-site request", async () => {
    expect((await remove("parking_lot", A, { "sec-fetch-site": "same-site" })).status).toBe(403);
  });
});
