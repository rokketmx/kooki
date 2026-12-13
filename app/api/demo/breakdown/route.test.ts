import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const takeDemoTurn = vi.fn();
const runBreakdown = vi.fn();
vi.mock("@/lib/quota", () => ({ takeDemoTurn }));
vi.mock("@/lib/ai/bedrock", () => ({ runBreakdown }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const { POST } = await import("./route");
const { signSession } = await import("@/lib/demo/session");

const SESSION = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const STEPS = [
  { title: "Open the doc", minutes: 4 },
  { title: "Write the title", minutes: 10 },
  { title: "List three points", minutes: 10 },
];
let cookie: string;

function breakdown(body: Record<string, unknown>, headers: Record<string, string> = {}) {
  return POST(
    new Request("http://localhost/api/demo/breakdown", {
      method: "POST",
      headers: { "content-type": "application/json", cookie, ...headers },
      body: JSON.stringify({ title: "Write the report", free_minutes: 12, locale: "en", ...body }),
    }),
  );
}

describe("POST /api/demo/breakdown", () => {
  beforeEach(() => {
    vi.stubEnv("DEMO_SESSION_SECRET", "secret-one");
    cookie = `kooki_demo=${signSession(SESSION)}`;
    takeDemoTurn.mockReset().mockResolvedValue(true);
    runBreakdown.mockReset().mockResolvedValue({ ok: true, output: { steps: STEPS } });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("answers the model's steps fitted to the free minutes the browser sent", async () => {
    const body = await (await breakdown({})).json();
    expect(body).toMatchObject({ mode: "ai", fits: true, free_minutes: 12 });
    expect(body.steps.map((s: { minutes: number }) => s.minutes)).toEqual([4, 4, 4]);
    expect(runBreakdown.mock.calls[0][0]).toContain('"free_minutes":12');
    expect(takeDemoTurn).toHaveBeenCalledWith(SESSION, expect.any(String));
  });

  it("plays scripted without a session, past a cap, with the backend down or when the model fails", async () => {
    cookie = "";
    expect(await (await breakdown({})).json()).toEqual({ mode: "scripted" });
    cookie = `kooki_demo=${signSession(SESSION)}`;
    takeDemoTurn.mockResolvedValueOnce(false);
    expect(await (await breakdown({})).json()).toEqual({ mode: "scripted" });
    takeDemoTurn.mockRejectedValueOnce(new Error("paused"));
    expect(await (await breakdown({})).json()).toEqual({ mode: "scripted" });
    runBreakdown.mockResolvedValueOnce({ ok: false, reason: "unavailable" });
    expect(await (await breakdown({})).json()).toEqual({ mode: "scripted" });
  });

  it("refuses bad input before spending a turn", async () => {
    expect((await breakdown({ title: "" })).status).toBe(400);
    expect((await breakdown({ free_minutes: 241 })).status).toBe(400);
    expect((await breakdown({ locale: "fr" })).status).toBe(400);
    expect((await breakdown({}, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(takeDemoTurn).not.toHaveBeenCalled();
  });
});
