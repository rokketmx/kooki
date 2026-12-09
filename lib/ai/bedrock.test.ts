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

const { runTurn } = await import("./bedrock");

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
      inferenceConfig: { maxTokens: 900 },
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

  it("treats an answer cut off at the token cap as invalid", async () => {
    send.mockResolvedValue({ ...toolUse(VALID), stopReason: "max_tokens" });
    expect(await runTurn("x")).toEqual({ ok: false, reason: "invalid" });
  });

  it("reports the model as unavailable when the call fails or times out", async () => {
    failure = new Error("ThrottlingException");
    expect(await runTurn("x")).toEqual({ ok: false, reason: "unavailable" });
  });
});
