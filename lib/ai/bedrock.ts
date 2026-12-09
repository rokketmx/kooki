import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ContentBlock,
  type Message,
} from "@aws-sdk/client-bedrock-runtime";
import { z } from "zod";
import { requireEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { APPLY_TURN_TOOL, applyTurnOutput, type ApplyTurnOutput } from "./apply-turn";
import { PROMPT_VERSION, SYSTEM_PROMPT } from "./system-prompt";

// One Converse call per turn (no SDK retries: the only retry is the one below, so a turn makes at
// most 2 calls of 8 s each) with the apply_turn tool forced (CLAUDE §6). Credentials come from the
// Bedrock integration's role: the app holds no AWS keys. A turn with a photo gets 12 s per call. If the output doesn't fit the schema, the
// model gets one retry with the validation error; after that the caller falls back.

// Fixed. 8 updates plus a 400-character reply in Spanish fit; a cut-off answer counts as invalid.
const MAX_TOKENS = 900;
const TIMEOUT_MS = 8_000;
// Reading a photo takes the model longer.
const PHOTO_TIMEOUT_MS = 12_000;

let client: BedrockRuntimeClient | null = null;
function bedrock(): BedrockRuntimeClient {
  client ??= new BedrockRuntimeClient({ region: requireEnv("BEDROCK_REGION"), maxAttempts: 1 });
  return client;
}

type Call = { messages: Message[]; signal: AbortSignal };

async function converse({ messages, signal }: Call): Promise<ContentBlock.ToolUseMember["toolUse"] | null> {
  const response = await bedrock().send(
    new ConverseCommand({
      modelId: requireEnv("BEDROCK_MODEL_ID"),
      system: [{ text: SYSTEM_PROMPT }],
      messages,
      inferenceConfig: { maxTokens: MAX_TOKENS, temperature: 0.2 },
      toolConfig: {
        tools: [
          {
            toolSpec: {
              name: APPLY_TURN_TOOL.name,
              description: APPLY_TURN_TOOL.description,
              inputSchema: { json: APPLY_TURN_TOOL.inputSchema },
            },
          },
        ],
        toolChoice: { tool: { name: APPLY_TURN_TOOL.name } },
      },
    }),
    { abortSignal: signal },
  );
  if (response.stopReason === "max_tokens") {
    log.warn("turn.model_max_tokens", { prompt: PROMPT_VERSION });
    return null;
  }
  const block = response.output?.message?.content?.find((part) => part.toolUse);
  return block?.toolUse ?? null;
}

export type ModelResult = { ok: true; output: ApplyTurnOutput } | { ok: false; reason: "invalid" | "unavailable" };

// `photo` is a cleaned JPEG (lib/photos/jpeg.ts). It goes to the model as bytes; no S3 link ever does.
export async function runTurn(userMessage: string, photo?: Uint8Array): Promise<ModelResult> {
  const content: ContentBlock[] = photo
    ? [{ image: { format: "jpeg", source: { bytes: photo } } }, { text: userMessage }]
    : [{ text: userMessage }];
  const messages: Message[] = [{ role: "user", content }];
  const timeout = photo ? PHOTO_TIMEOUT_MS : TIMEOUT_MS;
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const toolUse = await converse({ messages, signal: AbortSignal.timeout(timeout) });
      if (!toolUse) {
        log.warn("turn.model_no_tool", { attempt, prompt: PROMPT_VERSION });
        return { ok: false, reason: "invalid" };
      }
      const parsed = applyTurnOutput.safeParse(toolUse.input);
      if (parsed.success) return { ok: true, output: parsed.data };

      log.warn("turn.model_invalid", { attempt, prompt: PROMPT_VERSION, issues: parsed.error.issues.length });
      messages.push(
        { role: "assistant", content: [{ toolUse }] },
        {
          role: "user",
          content: [
            {
              toolResult: {
                toolUseId: toolUse.toolUseId,
                status: "error",
                content: [{ text: `Invalid apply_turn input. Fix it and call the tool again:\n${z.prettifyError(parsed.error)}` }],
              },
            },
          ],
        },
      );
    }
    return { ok: false, reason: "invalid" };
  } catch (error) {
    log.error("turn.model_unavailable", { error, prompt: PROMPT_VERSION });
    return { ok: false, reason: "unavailable" };
  }
}
