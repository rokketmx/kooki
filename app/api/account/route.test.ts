import { beforeEach, describe, expect, it, vi } from "vitest";

const signedInUser = vi.fn();
const deleteUser = vi.fn();
const deleteUserPhotos = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/photos/store", () => ({ deleteUserPhotos }));
vi.mock("@/lib/auth/admin", () => ({ authAdmin: () => ({ deleteUser }) }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), info: vi.fn() } }));

const { DELETE } = await import("./route");

const CONFIRM = { confirm: "delete-my-account" };

function remove(body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) {
  return DELETE(new Request("http://localhost/api/account", { method: "DELETE", headers, body: JSON.stringify(body) }));
}

describe("DELETE /api/account", () => {
  beforeEach(() => {
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db: {} });
    deleteUser.mockReset().mockResolvedValue({ data: { success: true }, error: null });
    deleteUserPhotos.mockReset().mockResolvedValue(0);
  });

  it("deletes the signed-in person, whatever id the body names", async () => {
    expect((await remove({ ...CONFIRM })).status).toBe(200);
    expect(deleteUser).toHaveBeenCalledWith({ userId: "u1" });
    expect(deleteUserPhotos).toHaveBeenCalledWith("u1");
    expect(deleteUserPhotos.mock.invocationCallOrder[0]).toBeLessThan(deleteUser.mock.invocationCallOrder[0]);
  });

  it("keeps the account when its photos can't be deleted", async () => {
    deleteUserPhotos.mockRejectedValue(new Error("photo_delete_failed"));
    expect((await remove(CONFIRM)).status).toBe(503);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it.each([
    ["no confirmation", {}],
    ["another word", { confirm: "yes" }],
    ["an id in the body", { ...CONFIRM, userId: "u2" }],
  ])("refuses %s", async (_case, body) => {
    expect((await remove(body)).status).toBe(400);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("refuses a cross-site request and a request without a session", async () => {
    expect((await remove(CONFIRM, { "content-type": "application/json", "sec-fetch-site": "cross-site" })).status).toBe(403);
    signedInUser.mockResolvedValue(null);
    expect((await remove(CONFIRM)).status).toBe(401);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("is 503 when the backend refuses", async () => {
    deleteUser.mockResolvedValue({ data: { success: false }, error: { code: "USER_HAS_DEPENDENT_ROWS" } });
    expect((await remove(CONFIRM)).status).toBe(503);
  });
});
