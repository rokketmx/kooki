import { beforeEach, describe, expect, it, vi } from "vitest";

const signedInUser = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn() } }));

const { DELETE } = await import("./route");

const ROW_ID = "6f1c1b7e-0000-4000-8000-0000000000aa";

let result: { data: { id: string }[] | null; error: { code: string } | null };
const db = { from: () => ({ delete: () => ({ eq: () => ({ select: async () => result }) }) }) };

function remove(id = ROW_ID, headers: Record<string, string> = {}) {
  return DELETE(new Request("http://localhost/x", { method: "DELETE", headers }), { params: Promise.resolve({ id }) });
}

describe("DELETE /api/memory/archive/:id", () => {
  beforeEach(() => {
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db });
    result = { data: [{ id: ROW_ID }], error: null };
  });

  it("deletes the archived item for good", async () => {
    expect((await remove()).status).toBe(200);
  });

  it("answers 404 when there's no such row (or it isn't theirs)", async () => {
    result = { data: [], error: null };
    expect((await remove()).status).toBe(404);
    expect((await remove("nope")).status).toBe(404);
  });

  it("answers 503 when the backend fails", async () => {
    result = { data: null, error: { code: "08006" } };
    expect((await remove()).status).toBe(503);
  });

  it("refuses cross-site and signed-out calls", async () => {
    expect((await remove(ROW_ID, { "sec-fetch-site": "same-site" })).status).toBe(403);
    signedInUser.mockResolvedValue(null);
    expect((await remove()).status).toBe(401);
  });
});
