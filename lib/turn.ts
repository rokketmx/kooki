import type { UserBackend } from "@/lib/auth/server";
import type { ApplyTurnOutput, ModelDoc, StateUpdate } from "@/lib/ai/apply-turn";
import { log } from "@/lib/log";
import { applyToDoc, planUpdates, type ApplyContext } from "@/lib/memory/apply";
import { MEMORY_DOCS, type MemoryDoc } from "@/lib/memory/docs";
import { DOC_SCHEMAS, type LoadedDocs } from "@/lib/memory/schema";
import { writeDoc } from "@/lib/memory/write";
import type { Hint } from "@/lib/proactive";

// The steps of POST /api/turn around the model call (CLAUDE §6, kooki-memoria).

type Json = Record<string, unknown>;

// The person's documents, each validated again: a row someone wrote straight through the Data API
// that doesn't fit its schema is left out of the turn (and never handed to the model).
export async function loadDocs(db: UserBackend): Promise<LoadedDocs> {
  const { data, error } = await db.from("memory_docs").select("doc, content");
  if (error) throw new Error(error.code ?? "read_failed");
  const docs: Record<string, unknown> = {};
  let skipped = 0;
  for (const row of (data ?? []) as { doc: string; content: unknown }[]) {
    if (!(MEMORY_DOCS as readonly string[]).includes(row.doc)) continue;
    const parsed = DOC_SCHEMAS[row.doc as MemoryDoc].safeParse(row.content);
    if (parsed.success) docs[row.doc] = parsed.data;
    else skipped++;
  }
  if (skipped > 0) log.warn("turn.docs_skipped", { skipped });
  return docs as LoadedDocs;
}

export type SaveResult = { saved: ModelDoc[]; unsaved: number; dropped: number };

// Writes each document's updates with optimistic versioning. The updates are applied to the
// content read inside writeDoc, so a concurrent change on another device isn't overwritten.
export async function saveUpdates(
  db: UserBackend,
  userId: string,
  updates: readonly StateUpdate[],
  ctx: ApplyContext,
): Promise<SaveResult> {
  const { planned, dropped } = planUpdates(updates);
  let skipped = 0;
  const results = await Promise.all(
    planned.map(async ({ doc, ops }) => {
      let notApplied = 0;
      const result = await writeDoc(db, userId, doc, (current) => {
        const applied = applyToDoc(doc, current, ops, ctx);
        if (applied === "invalid") return "invalid";
        notApplied = ops.length - applied.applied;
        return applied.applied === 0 ? "missing" : (applied.content as Json);
      }).catch((error: unknown) => {
        log.error("turn.write_threw", { error, doc });
        return "failed" as const;
      });
      skipped += notApplied;
      return { doc, result };
    }),
  );
  const saved = results.filter((r) => r.result === "ok").map((r) => r.doc);
  const unsaved = results.filter((r) => r.result !== "ok" && r.result !== "missing").length;
  return { saved, unsaved, dropped: dropped + skipped };
}

// When the model can't answer, the capture still isn't lost: it goes to parked ideas.
const PARKED_MAX = 280;

export function parkedUpdate(input: string): StateUpdate {
  const text = input.length > PARKED_MAX ? `${input.slice(0, PARKED_MAX - 1).trimEnd()}…` : input;
  return { doc: "parking_lot", op: "add", data: { text } };
}

export type Reply = {
  text: string;
  question: string | null;
  next_action: { title: string; minutes: number } | null;
  hint: Hint | null;
};

// A question is only shown with the hint it's about, so "Why are you asking me this?" always has an
// answer; a hint_id that isn't one of this turn's hints drops both. The evidence sent to the browser
// is the code's, never the model's. Exclamation marks go too (calm tone, kooki's rules).
const calm = (value: string) => value.replace(/[¡!]/g, "").trim();

export function cleanReply(reply: ApplyTurnOutput["assistant_reply"], hints: readonly Hint[]): Reply {
  const hint = reply.hint_id ? (hints.find((h) => h.id === reply.hint_id) ?? null) : null;
  const question = hint && reply.question ? calm(reply.question) : "";
  return {
    text: calm(reply.text) || reply.text,
    question: question || null,
    next_action: reply.next_action ?? null,
    hint: question ? hint : null,
  };
}
