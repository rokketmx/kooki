import { beforeEach, describe, expect, it, vi } from "vitest";

const signedInUser = vi.fn();
const photoUrl = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/photos/store", () => ({ photoUrl }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn() } }));

const { GET } = await import("./route");

const ID = "6f1c1b7e-0000-4000-8000-0000000000aa";
let row: { data: unknown; error: unknown };
// The oldest created_at the route asked for.
let since: string | undefined;
const db = {
  from: () => ({
    select: () => ({
      eq: () => ({
        gt: (_column: string, value: string) => {
          since = value;
          return { maybeSingle: async () => row };
        },
      }),
    }),
  }),
};

function open(id = ID, headers: Record<string, string> = {}) {
  return GET(new Request("http://localhost/x", { headers }), { params: Promise.resolve({ id }) });
}

describe("GET /api/photos/:id", () => {
  beforeEach(() => {
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db });
    photoUrl.mockReset().mockResolvedValue("https://bucket.example/photos/x.jpg?sig");
    row = { data: { id: ID }, error: null };
  });

  it("sends the owner to a short-lived link, never cached", async () => {
    const res = await open();
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://bucket.example/photos/x.jpg?sig");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(photoUrl).toHaveBeenCalledWith(ID);
  });

  it("asks only for a photo younger than the retention: an older one's object is gone", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
    await open();
    vi.useRealTimers();
    expect(since).toBe("2026-12-01T12:00:00.000Z");
  });

  it("answers 404 for someone else's photo (RLS hides the row) or a bad id", async () => {
    row = { data: null, error: null };
    expect((await open()).status).toBe(404);
    expect((await open("../x")).status).toBe(404);
    expect(photoUrl).not.toHaveBeenCalled();
  });

  it("refuses another site and a missing session", async () => {
    expect((await open(ID, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    signedInUser.mockResolvedValue(null);
    expect((await open()).status).toBe(401);
  });

  it("answers 503 when the backend fails", async () => {
    row = { data: null, error: { code: "08006" } };
    expect((await open()).status).toBe(503);
  });
});
