import { beforeEach, describe, expect, it, vi } from "vitest";

const signedInUser = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), info: vi.fn() } }));

const { GET } = await import("./route");

// Data API stand-in: each table answers with its scripted result.
function fakeDb(tables: Record<string, { data: unknown; error: unknown }>) {
  return {
    from(table: string) {
      const result = Promise.resolve(tables[table]);
      const builder = { select: () => builder, order: () => result, maybeSingle: () => result };
      return builder;
    },
  };
}

describe("GET /api/export", () => {
  beforeEach(() => signedInUser.mockReset());

  it("downloads the person's documents, archived items, consent record and interaction events", async () => {
    const memory = [{ doc: "profile_rules", content: { display_name: "Lucía" }, version: 2, updated_at: "x" }];
    const archive = [{ doc: "groceries", item: { id: "i1", name: "Café" }, reason: "assistant", archived_at: "x" }];
    const consent = { adult_confirmed_at: "x", sensitive_consent_at: "x", privacy_version: "2026-12-v1" };
    const events = [{ type: "hint_dismissed", hint_type: "meal_gap", at: "x" }];
    signedInUser.mockResolvedValue({
      userId: "u1",
      db: fakeDb({
        memory_docs: { data: memory, error: null },
        archive_docs: { data: archive, error: null },
        consents: { data: consent, error: null },
        interaction_events: { data: events, error: null },
      }),
    });
    const response = await GET(new Request("http://localhost/api/export"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="kooki-memory-\d{4}-\d{2}-\d{2}\.json"$/);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ app: "kooki", consent, memory, archive, events });
  });

  it("refuses a download started by another site", async () => {
    const response = await GET(new Request("http://localhost/api/export", { headers: { "sec-fetch-site": "cross-site" } }));
    expect(response.status).toBe(403);
    expect(signedInUser).not.toHaveBeenCalled();
  });

  it("is 401 without a session", async () => {
    signedInUser.mockResolvedValue(null);
    expect((await GET(new Request("http://localhost/api/export"))).status).toBe(401);
  });

  it("is 503 when the backend can't read", async () => {
    signedInUser.mockResolvedValue({
      userId: "u1",
      db: fakeDb({
        memory_docs: { data: [], error: null },
        archive_docs: { data: null, error: { code: "x" } },
        consents: { data: null, error: null },
        interaction_events: { data: [], error: null },
      }),
    });
    expect((await GET(new Request("http://localhost/api/export"))).status).toBe(503);
  });
});
