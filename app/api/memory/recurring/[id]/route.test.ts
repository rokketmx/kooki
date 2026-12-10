import { beforeEach, describe, expect, it, vi } from "vitest";

const signedInUser = vi.fn();
const writeDoc = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/memory/write", () => ({ writeDoc }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), info: vi.fn() } }));

const { POST } = await import("./route");

const A = "6f1c1b7e-0000-4000-8000-000000000001";
const B = "6f1c1b7e-0000-4000-8000-000000000002";
const swimming = { id: B, title: "Natación", days: [2, 4], start: "17:00", kind: "activity", leave_minutes: 15, bring: [], status: "proposed" };
const CALENDAR = {
  events: [{ id: A, date: "2026-12-11", start: "13:30", title: "Junta", kind: "meeting", source: "text" }],
  recurring: [swimming],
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

const confirm = (id: string, headers: Record<string, string> = {}) =>
  POST(new Request("http://localhost/x", { method: "POST", headers }), { params: Promise.resolve({ id }) });

describe("POST /api/memory/recurring/:id", () => {
  beforeEach(() => {
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db: {} });
    writeDoc.mockReset();
  });

  it("confirms a proposed weekly event", async () => {
    const written = writesAgainst(CALENDAR);
    expect((await confirm(B)).status).toBe(200);
    expect(writeDoc).toHaveBeenCalledWith({}, "u1", "calendar_context", expect.any(Function));
    expect(written()).toEqual({ ...CALENDAR, recurring: [{ ...swimming, status: "active" }] });
  });

  it.each([
    ["a one-off event", A, 404],
    ["an unknown id", "6f1c1b7e-0000-4000-8000-0000000000ff", 404],
    ["an id that isn't a UUID", "1", 404],
  ])("refuses %s", async (_case, id, status) => {
    writesAgainst(CALENDAR);
    expect((await confirm(id)).status).toBe(status);
  });

  it("is 404 without a calendar", async () => {
    writesAgainst(null);
    expect((await confirm(B)).status).toBe(404);
  });

  it("refuses a cross-site request before reading the session", async () => {
    expect((await confirm(B, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(signedInUser).not.toHaveBeenCalled();
  });

  it("is 401 without a session", async () => {
    signedInUser.mockResolvedValue(null);
    expect((await confirm(B)).status).toBe(401);
  });
});
