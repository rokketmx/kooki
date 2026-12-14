import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
// A failing call throws from a plain function: a rejected promise kept in a vi.fn's results is
// reported by vitest as a test error even after the code under test caught it.
let failure: Error | null = null;
vi.mock("@aws-sdk/client-bedrock-runtime", () => ({
  BedrockRuntimeClient: vi.fn(function BedrockRuntimeClient() {
    return {
      send: async (...args: unknown[]) => {
        if (failure) throw failure;
        return send(...args);
      },
    };
  }),
  ConverseCommand: vi.fn(function ConverseCommand(input: unknown) {
    return { input };
  }),
}));
vi.mock("@/lib/log", () => ({ log: { error: () => {}, warn: () => {}, info: () => {} } }));
vi.stubEnv("BEDROCK_REGION", "us-east-2");
vi.stubEnv("BEDROCK_MODEL_ID", "test-model");

const { runBreakdown, runTurn } = await import("./bedrock");

const VALID = { intent: "chat", state_updates: [], assistant_reply: { text: "Hola." } };
const toolUse = (input: unknown) => ({ output: { message: { content: [{ toolUse: { toolUseId: "t1", name: "apply_turn", input } }] } } });

describe("runTurn", () => {
  beforeEach(() => {
    send.mockReset();
    failure = null;
  });

  it("forces the apply_turn tool with a fixed token cap", async () => {
    send.mockResolvedValue(toolUse(VALID));
    expect(await runTurn("<input>\"hola\"</input>")).toEqual({ ok: true, output: VALID });
    const { input } = send.mock.calls[0][0] as { input: Record<string, never> };
    expect(input).toMatchObject({
      modelId: "test-model",
      inferenceConfig: { maxTokens: 1_200 },
      toolConfig: { toolChoice: { tool: { name: "apply_turn" } } },
    });
    expect(send.mock.calls[0][1].abortSignal).toBeInstanceOf(AbortSignal);
  });

  it("sends a photo as JPEG bytes before the text", async () => {
    send.mockResolvedValue(toolUse(VALID));
    const photo = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    await runTurn("<input>\"\"</input>", photo);
    const { input } = send.mock.calls[0][0] as { input: { messages: { content: unknown[] }[] } };
    expect(input.messages[0].content).toEqual([{ image: { format: "jpeg", source: { bytes: photo } } }, { text: "<input>\"\"</input>" }]);
  });

  it("retries once with the validation error, then gives up", async () => {
    send.mockResolvedValueOnce(toolUse({ intent: "nope" })).mockResolvedValueOnce(toolUse(VALID));
    expect(await runTurn("x")).toMatchObject({ ok: true });
    const retry = (send.mock.calls[1][0] as { input: { messages: { content: { toolResult?: { status: string } }[] }[] } }).input;
    expect(retry.messages).toHaveLength(3);
    expect(retry.messages[2].content[0].toolResult?.status).toBe("error");

    send.mockReset().mockResolvedValue(toolUse({ intent: "nope" }));
    expect(await runTurn("x")).toEqual({ ok: false, reason: "invalid" });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("asks again when the code can't read a day, instead of losing the event", async () => {
    const turn = (data: Record<string, unknown>) => ({ ...VALID, state_updates: [{ doc: "calendar_context", op: "add", data: { title: "Festival", ...data } }] });
    for (const data of [{ day: "viernes" }, { day: "" }, { day: 5 }, { day: "friday", payment_due: "soon" }, { day: " ".repeat(30) + "friday" }]) {
      send.mockReset().mockResolvedValueOnce(toolUse(turn(data))).mockResolvedValueOnce(toolUse(turn({ day: "friday" })));
      expect(await runTurn("x")).toEqual({ ok: true, output: turn({ day: "friday" }) });
      expect(send).toHaveBeenCalledTimes(2);
    }
    expect(JSON.stringify(send.mock.calls[1])).toContain("friday_next_week");
  });

  it("treats an answer cut off at the token cap as invalid", async () => {
    send.mockResolvedValue({ ...toolUse(VALID), stopReason: "max_tokens" });
    expect(await runTurn("x")).toEqual({ ok: false, reason: "invalid" });
  });

  it("reports the model as unavailable when the call fails or times out", async () => {
    failure = new Error("ThrottlingException");
    expect(await runTurn("x")).toEqual({ ok: false, reason: "unavailable" });
  });
});

describe("runBreakdown", () => {
  const STEPS = { steps: [1, 2, 3, 4].map((n) => ({ title: `Paso ${n}`, minutes: n })) };

  beforeEach(() => {
    send.mockReset();
    failure = null;
  });

  it("forces the break_down tool with its own small token cap and keeps 3 steps", async () => {
    send.mockResolvedValue(toolUse(STEPS));
    const result = await runBreakdown("<task>\"bodega\"</task>");
    expect(result).toEqual({ ok: true, output: { steps: STEPS.steps.slice(0, 3) } });
    const { input } = send.mock.calls[0][0] as { input: Record<string, never> };
    expect(input).toMatchObject({ inferenceConfig: { maxTokens: 300 }, toolConfig: { toolChoice: { tool: { name: "break_down" } } } });
  });

  it("retries once when there are fewer than 3 steps, then gives up", async () => {
    send.mockResolvedValue(toolUse({ steps: STEPS.steps.slice(0, 2) }));
    expect(await runBreakdown("x")).toEqual({ ok: false, reason: "invalid" });
    expect(send).toHaveBeenCalledTimes(2);
  });
});
