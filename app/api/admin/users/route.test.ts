import { beforeEach, describe, expect, it, vi } from "vitest";

const signedInUser = vi.fn();
const recordAdminAction = vi.fn();
const finishAdminAction = vi.fn();
const isAdmin = vi.fn();
const admin = { listUsers: vi.fn(), banUser: vi.fn(), unbanUser: vi.fn(), deleteUser: vi.fn() };
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/auth/admin", () => ({ authAdmin: () => admin }));
vi.mock("@/lib/admin/audit", () => ({ recordAdminAction, finishAdminAction, isAdmin }));
const deleteUserPhotos = vi.fn();
vi.mock("@/lib/photos/store", () => ({ deleteUserPhotos }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), info: vi.fn() } }));

const { POST } = await import("./route");

// The signed-in person's Data API client: app_admins answers with their row, or none.
function session(isAdmin: boolean) {
  const result = Promise.resolve({ data: isAdmin ? { user_id: "me" } : null, error: null });
  const builder = { select: () => builder, maybeSingle: () => result };
  return { userId: "me", db: { from: () => builder } };
}

const TARGET = { id: "u2", email: "ana@kooki.invalid", banned: false, createdAt: "2026-12-01T00:00:00Z" };

function post(body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) {
  return POST(new Request("http://localhost/api/admin/users", { method: "POST", headers, body: JSON.stringify(body) }));
}

describe("POST /api/admin/users", () => {
  beforeEach(() => {
    signedInUser.mockReset().mockResolvedValue(session(true));
    recordAdminAction.mockReset().mockResolvedValue("7");
    finishAdminAction.mockReset().mockResolvedValue(undefined);
    isAdmin.mockReset().mockResolvedValue(false);
    admin.listUsers.mockReset().mockResolvedValue({ data: { users: [TARGET], total: 1 }, error: null });
    for (const fn of [admin.banUser, admin.unbanUser, admin.deleteUser]) fn.mockReset().mockResolvedValue({ data: {}, error: null });
    deleteUserPhotos.mockReset().mockResolvedValue(0);
  });

  it("finds an account by exact email and shows only its status", async () => {
    const response = await post({ email: "ANA@kooki.invalid", action: "find" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ email: TARGET.email, banned: false, created_at: TARGET.createdAt });
    expect(recordAdminAction).not.toHaveBeenCalled();
  });

  it("blocks, unblocks and deletes, recording each in admin_audit", async () => {
    expect((await post({ email: TARGET.email, action: "block" })).status).toBe(200);
    expect(admin.banUser).toHaveBeenCalledWith({ userId: "u2" });
    expect((await post({ email: TARGET.email, action: "unblock" })).status).toBe(200);
    expect(admin.unbanUser).toHaveBeenCalledWith({ userId: "u2" });
    expect((await post({ email: TARGET.email, action: "delete", confirm_email: TARGET.email })).status).toBe(200);
    expect(admin.deleteUser).toHaveBeenCalledWith({ userId: "u2" });
    expect(deleteUserPhotos).toHaveBeenCalledTimes(1);
    expect(deleteUserPhotos).toHaveBeenCalledWith("u2");
    expect(recordAdminAction.mock.calls).toEqual([
      ["me", "block", "u2"],
      ["me", "unblock", "u2"],
      ["me", "delete", "u2"],
    ]);
    expect(finishAdminAction.mock.calls).toEqual(Array(3).fill(["7", "done"]));
  });

  it("deletes only when the email is typed again", async () => {
    expect((await post({ email: TARGET.email, action: "delete" })).status).toBe(400);
    expect((await post({ email: TARGET.email, action: "delete", confirm_email: "otra@kooki.invalid" })).status).toBe(400);
    expect(admin.deleteUser).not.toHaveBeenCalled();
  });

  it("is 404 when no account has exactly that email", async () => {
    admin.listUsers.mockResolvedValue({ data: { users: [{ ...TARGET, email: "ana.maria@kooki.invalid" }], total: 1 }, error: null });
    expect((await post({ email: TARGET.email, action: "block" })).status).toBe(404);
    expect(admin.banUser).not.toHaveBeenCalled();
  });

  it("won't let an admin block or delete themselves", async () => {
    admin.listUsers.mockResolvedValue({ data: { users: [{ ...TARGET, id: "me" }], total: 1 }, error: null });
    expect((await post({ email: TARGET.email, action: "block" })).status).toBe(400);
    expect(admin.banUser).not.toHaveBeenCalled();
  });

  it("refuses someone who isn't an admin, before looking anyone up", async () => {
    signedInUser.mockResolvedValue(session(false));
    expect((await post({ email: TARGET.email, action: "find" })).status).toBe(403);
    expect(admin.listUsers).not.toHaveBeenCalled();
  });

  it("refuses a cross-site request and a request without a session", async () => {
    expect((await post({ email: TARGET.email, action: "find" }, { "content-type": "application/json", "sec-fetch-site": "cross-site" })).status).toBe(403);
    signedInUser.mockResolvedValue(null);
    expect((await post({ email: TARGET.email, action: "find" })).status).toBe(401);
  });

  it("won't block or delete another admin", async () => {
    isAdmin.mockResolvedValue(true);
    expect((await post({ email: TARGET.email, action: "block" })).status).toBe(400);
    expect(admin.banUser).not.toHaveBeenCalled();
  });

  it("does nothing when the audit record can't be written", async () => {
    recordAdminAction.mockRejectedValue(new Error("db down"));
    expect((await post({ email: TARGET.email, action: "delete", confirm_email: TARGET.email })).status).toBe(503);
    expect(admin.deleteUser).not.toHaveBeenCalled();
  });

  it("is 503 when the backend refuses the change (the attempt stays recorded, as failed)", async () => {
    admin.banUser.mockResolvedValue({ data: {}, error: { code: "x" } });
    expect((await post({ email: TARGET.email, action: "block" })).status).toBe(503);
    expect(recordAdminAction).toHaveBeenCalledWith("me", "block", "u2");
    expect(finishAdminAction).toHaveBeenCalledWith("7", "failed");
  });

  it("keeps the account, recorded as failed, when its photos can't be deleted first", async () => {
    deleteUserPhotos.mockRejectedValue(new Error("s3 down"));
    expect((await post({ email: TARGET.email, action: "delete", confirm_email: TARGET.email })).status).toBe(503);
    expect(admin.deleteUser).not.toHaveBeenCalled();
    expect(finishAdminAction).toHaveBeenCalledWith("7", "failed");
  });

  it("still answers that it was done when only its outcome couldn't be noted", async () => {
    finishAdminAction.mockRejectedValue(new Error("db down"));
    expect((await post({ email: TARGET.email, action: "block" })).status).toBe(200);
  });
});
