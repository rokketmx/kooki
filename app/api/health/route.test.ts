import { beforeEach, describe, expect, it, vi } from "vitest";

const pingDatabase = vi.fn<() => Promise<void>>();
vi.mock("@/lib/db/ping", () => ({ pingDatabase }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn() } }));

const { GET } = await import("./route");

describe("GET /api/health", () => {
  beforeEach(() => {
    pingDatabase.mockReset();
  });

  it("answers 200 when Postgres answers", async () => {
    pingDatabase.mockResolvedValue();
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 503 without internals when Postgres fails", async () => {
    pingDatabase.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.1:5432"));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "unavailable" });
  });
});
