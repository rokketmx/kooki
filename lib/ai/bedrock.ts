import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ContentBlock,
  type Message,
  type ToolInputSchema,
} from "@aws-sdk/client-bedrock-runtime";
import { z } from "zod";
import { requireEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { APPLY_TURN_TOOL, applyTurnOutput, type ApplyTurnOutput } from "./apply-turn";
import { BREAK_DOWN_TOOL, BREAKDOWN_PROMPT, BREAKDOWN_PROMPT_VERSION, breakDownOutput, type BreakDownOutput } from "./break-down";
import { PROMPT_VERSION, SYSTEM_PROMPT } from "./system-prompt";

// One Converse call per request with one tool forced (CLAUDE §6): apply_turn for a turn, break_down
// for "Hazlo más pequeño". No SDK retries: the only retry is the one below, so a request makes at most 2
// calls. Credentials come from the Bedrock integration's role: the app holds no AWS keys. If the output
// doesn't fit the schema, the model gets one retry with the validation error; after that the caller
// falls back.

// Fixed. 8 updates with the person's words plus a 400-character reply in Spanish fit; a cut-off answer
// counts as invalid.
const TURN_MAX_TOKENS = 1_200;
// 3 short steps.
const BREAKDOWN_MAX_TOKENS = 300;
const TIMEOUT_MS = 8_000;
// Reading a photo takes the model longer.
const PHOTO_TIMEOUT_MS = 12_000;

let client: BedrockRuntimeClient | null = null;
function bedrock(): BedrockRuntimeClient {
  client ??= new BedrockRuntimeClient({ region: requireEnv("BEDROCK_REGION"), maxAttempts: 1 });
  return client;
}

type Tool = { name: string; description: string; inputSchema: NonNullable<ToolInputSchema.JsonMember["json"]> };
type Request<T> = {
  // Names the request in the logs ("turn", "breakdown").
  event: string;
  prompt: { text: string; version: string };
  tool: Tool;
  output: z.ZodType<T>;
  maxTokens: number;
  timeoutMs: number;
  content: ContentBlock[];
};

export type ModelResult<T> = { ok: true; output: T } | { ok: false; reason: "invalid" | "unavailable" };

async function converse<T>(request: Request<T>, messages: Message[]): Promise<ContentBlock.ToolUseMember["toolUse"] | null> {
  const { tool } = request;
  const response = await bedrock().send(
    new ConverseCommand({
      modelId: requireEnv("BEDROCK_MODEL_ID"),
      system: [{ text: request.prompt.text }],
      messages,
      inferenceConfig: { maxTokens: request.maxTokens, temperature: 0.2 },
      toolConfig: {
        tools: [{ toolSpec: { name: tool.name, description: tool.description, inputSchema: { json: tool.inputSchema } } }],
        toolChoice: { tool: { name: tool.name } },
      },
    }),
    { abortSignal: AbortSignal.timeout(request.timeoutMs) },
  );
  if (response.stopReason === "max_tokens") {
    log.warn(`${request.event}.model_max_tokens`, { prompt: request.prompt.version });
    return null;
  }
  const block = response.output?.message?.content?.find((part) => part.toolUse);
  return block?.toolUse ?? null;
}

async function callTool<T>(request: Request<T>): Promise<ModelResult<T>> {
  const { event, tool } = request;
  const prompt = request.prompt.version;
  const messages: Message[] = [{ role: "user", content: request.content }];
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const toolUse = await converse(request, messages);
      if (!toolUse) {
        log.warn(`${event}.model_no_tool`, { attempt, prompt });
        return { ok: false, reason: "invalid" };
      }
      const parsed = request.output.safeParse(toolUse.input);
      if (parsed.success) return { ok: true, output: parsed.data };

      log.warn(`${event}.model_invalid`, { attempt, prompt, issues: parsed.error.issues.length });
      messages.push(
        { role: "assistant", content: [{ toolUse }] },
        {
          role: "user",
          content: [
            {
              toolResult: {
                toolUseId: toolUse.toolUseId,
                status: "error",
                content: [{ text: `Invalid ${tool.name} input. Fix it and call the tool again:\n${z.prettifyError(parsed.error)}` }],
              },
            },
          ],
        },
      );
    }
    return { ok: false, reason: "invalid" };
  } catch (error) {
    log.error(`${event}.model_unavailable`, { error, prompt });
    return { ok: false, reason: "unavailable" };
  }
}

// `photo` is a cleaned JPEG (lib/photos/jpeg.ts). It goes to the model as bytes; no S3 link ever does.
export function runTurn(userMessage: string, photo?: Uint8Array): Promise<ModelResult<ApplyTurnOutput>> {
  return callTool({
    event: "turn",
    prompt: { text: SYSTEM_PROMPT, version: PROMPT_VERSION },
    tool: APPLY_TURN_TOOL,
    output: applyTurnOutput,
    maxTokens: TURN_MAX_TOKENS,
    timeoutMs: photo ? PHOTO_TIMEOUT_MS : TIMEOUT_MS,
    content: photo ? [{ image: { format: "jpeg", source: { bytes: photo } } }, { text: userMessage }] : [{ text: userMessage }],
  });
}

// `message` comes from breakDownMessage (lib/ai/break-down.ts).
export function runBreakdown(message: string): Promise<ModelResult<BreakDownOutput>> {
  return callTool({
    event: "breakdown",
    prompt: { text: BREAKDOWN_PROMPT, version: BREAKDOWN_PROMPT_VERSION },
    tool: BREAK_DOWN_TOOL,
    output: breakDownOutput,
    maxTokens: BREAKDOWN_MAX_TOKENS,
    timeoutMs: TIMEOUT_MS,
    content: [{ text: message }],
  });
}
