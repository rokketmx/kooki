import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveSeed } from "@/lib/demo/seed";
import type { LoadedDocs } from "@/lib/memory/schema";
import { turnContext } from "@/lib/proactive";

const takeDemoTurn = vi.fn();
const runTurn = vi.fn();
vi.mock("@/lib/quota", () => ({ takeDemoTurn }));
vi.mock("@/lib/ai/bedrock", () => ({ runTurn }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const { POST } = await import("./route");
const { signSession } = await import("@/lib/demo/session");

const SESSION = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const COFFEE = "160d8941-1a9b-46a8-a213-482e82b681e6";
const CARPOOL = "ec20a941-c5a9-47f2-9b83-7245eb98aa02";
const seed = JSON.parse(readFileSync("public/demo/seed.en.json", "utf8"));

let docs: ReturnType<typeof resolveSeed>;
let cookie: string;

function turn(body: Record<string, unknown>, headers: Record<string, string> = {}) {
  return POST(
    new Request("http://localhost/api/demo/turn", {
      method: "POST",
      headers: { "content-type": "application/json", cookie, ...headers },
      body: JSON.stringify({ docs, ...body }),
    }),
  );
}

const modelSays = (state_updates: unknown[], reply: Record<string, unknown> = {}) =>
  runTurn.mockResolvedValue({
    ok: true,
    output: { intent: "groceries", state_updates, assistant_reply: { text: "Noted!", hint_id: null, question: null, next_action: null, ...reply } },
  });

describe("POST /api/demo/turn", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T18:00:00Z"));
    vi.stubEnv("DEMO_SESSION_SECRET", "secret-one");
    docs = resolveSeed(seed, new Date());
    cookie = `kooki_demo=${signSession(SESSION)}`;
    takeDemoTurn.mockReset().mockResolvedValue(true);
    runTurn.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("applies the model's updates to Alex's documents and sends them back, writing nothing", async () => {
    modelSays([
      { doc: "groceries", op: "add", data: { name: "Tortillas", on_list: true } },
      { doc: "parking_lot", op: "archive", id: CARPOOL, data: {} },
      { doc: "followups", op: "update", id: "not-an-id", data: { status: "done" } },
    ]);
    const res = await turn({ text: "out of tortillas, and forget the carpool app" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ mode: "ai", intent: "groceries", reply: { text: "Noted" }, deadlines: [] });
    expect(takeDemoTurn).toHaveBeenCalledWith(SESSION, "2026-12-09");
    expect(Object.keys(body.docs).sort()).toEqual(["groceries", "parking_lot"]);
    const added = body.docs.groceries.items.find((item: { name: string }) => item.name === "Tortillas");
    expect(added.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.docs.parking_lot.ideas.map((idea: { id: string }) => idea.id)).not.toContain(CARPOOL);
    expect(body.archived).toEqual([expect.objectContaining({ doc: "parking_lot", item: expect.objectContaining({ id: CARPOOL }) })]);
    // The model reads the documents the browser sent, with the hints the code computed from them.
    expect(runTurn.mock.calls[0][0]).toContain("Coffee beans");
  });

  it("keeps the code's evidence for the hint the model chose", async () => {
    const restock = turnContext(docs as LoadedDocs, new Date()).hints.find((hint) => hint.type === "restock");
    modelSays([], { hint_id: restock?.id, question: "Add coffee to the list?" });
    const body = await (await turn({ text: "hi" })).json();
    expect(body.reply.question).toBe("Add coffee to the list?");
    expect(body.reply.hint.evidence[0]).toMatchObject({ doc: "groceries", id: COFFEE });
  });

  it("answers mode scripted without a session, past a cap, with the backend down or the model failing", async () => {
    cookie = `kooki_demo=${SESSION}.forged`;
    expect(await (await turn({ text: "hi" })).json()).toEqual({ mode: "scripted" });
    expect(takeDemoTurn).not.toHaveBeenCalled();
    // Without a session the body isn't even read: a malformed one still gets the scripted reply.
    cookie = "";
    expect(await (await turn({ text: "x".repeat(2001) })).json()).toEqual({ mode: "scripted" });

    cookie = `kooki_demo=${signSession(SESSION)}`;
    takeDemoTurn.mockResolvedValueOnce(false);
    expect(await (await turn({ text: "hi" })).json()).toEqual({ mode: "scripted" });
    takeDemoTurn.mockRejectedValueOnce(new Error("paused"));
    expect(await (await turn({ text: "hi" })).json()).toEqual({ mode: "scripted" });
    expect(runTurn).not.toHaveBeenCalled();

    // Nothing of what the model sent could be filed.
    modelSays([{ doc: "groceries", op: "update", id: "nope", data: { on_list: true } }]);
    expect(await (await turn({ text: "hi" })).json()).toEqual({ mode: "scripted" });

    runTurn.mockResolvedValue({ ok: false, reason: "unavailable" });
    const res = await turn({ text: "hi" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ mode: "scripted" });
  });

  it("refuses documents that don't fit their schema, unknown documents, too much memory or no profile", async () => {
    const bad = (extra: Record<string, unknown>) => turn({ text: "hi", ...extra });
    expect((await bad({ docs: { ...docs, groceries: { items: "x" } } })).status).toBe(400);
    expect((await bad({ docs: { ...docs, user_id: "u2" } })).status).toBe(400);
    expect((await bad({ docs: { ...docs, profile_rules: undefined } })).status).toBe(400);
    const ideas = Array.from({ length: 120 }, (_, n) => ({
      id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      text: "y".repeat(200),
      created_at: "2026-12-01T00:00:00.000Z",
      review_on: "2026-12-12",
    }));
    expect((await bad({ docs: { ...docs, parking_lot: { ideas } } })).status).toBe(400);
    expect(takeDemoTurn).not.toHaveBeenCalled();
  });

  it("refuses cross-site requests, extra fields, too much text and photos that aren't JPEG", async () => {
    expect((await turn({ text: "hi" }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await turn({ text: "hi" }, { "content-type": "text/plain" })).status).toBe(403);
    expect((await turn({ text: "hi", user_id: "u2" })).status).toBe(400);
    expect((await turn({ text: "x".repeat(2001) })).status).toBe(400);
    expect((await turn({ text: "" })).status).toBe(400);
    expect((await turn({ photo: Buffer.from("not a jpeg").toString("base64") })).status).toBe(400);
    expect(takeDemoTurn).not.toHaveBeenCalled();
  });
});
