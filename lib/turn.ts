import type { UserBackend } from "@/lib/auth/server";
import type { ApplyTurnOutput, ModelDoc, StateUpdate } from "@/lib/ai/apply-turn";
import { log } from "@/lib/log";
import { applyToDoc, planUpdates, type ApplyContext, type Planned } from "@/lib/memory/apply";
import { ARCHIVE_DOCS, findItem, type ArchiveDoc, type ArchivedItem } from "@/lib/memory/archive";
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

export type SaveResult = { saved: ModelDoc[]; unsaved: number; dropped: number; archived: number };

// The items this document's archive operations would take out, read from the documents loaded for the turn.
function toArchive({ doc, ops }: Planned, docs: LoadedDocs): ArchivedItem[] {
  if (!(ARCHIVE_DOCS as readonly string[]).includes(doc)) return [];
  const content = docs[doc as ArchiveDoc] as Json | undefined;
  if (!content) return [];
  // One copy per item, even if the model asks to archive the same id twice.
  const ids = new Set(ops.flatMap((op) => (op.op === "archive" && op.id ? [op.id] : [])));
  return [...ids].flatMap((id) => {
    const found = findItem(doc as ArchiveDoc, content, id);
    return found ? [{ doc: doc as ArchiveDoc, ...found }] : [];
  });
}

// Soft delete: the copy goes to archive_docs before the document loses the item, so nothing is lost
// if the second write fails. An archive whose copy couldn't be kept doesn't run.
async function keepCopies(db: UserBackend, items: ArchivedItem[]): Promise<{ id: string; itemId: string }[] | null> {
  if (items.length === 0) return [];
  const { data, error } = await db.from("archive_docs").insert(items).select("id, item");
  if (error) {
    log.error("turn.archive_failed", { error: error.code });
    return null;
  }
  return (data as { id: string; item: { id: string } }[]).map((row) => ({ id: row.id, itemId: row.item.id }));
}

// Takes back the copies of items the document surely still has (its write was refused, or that archive
// didn't apply).
async function dropCopies(db: UserBackend, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await db.from("archive_docs").delete().in("id", ids);
  if (error) log.warn("turn.archive_cleanup_failed", { error: error.code, rows: ids.length });
}

// Writes each document's updates with optimistic versioning. The updates are applied to the
// content read inside writeDoc, so a concurrent change on another device isn't overwritten.
export async function saveUpdates(
  db: UserBackend,
  userId: string,
  updates: readonly StateUpdate[],
  ctx: ApplyContext,
  docs: LoadedDocs,
): Promise<SaveResult> {
  const { planned, dropped } = planUpdates(updates);
  let skipped = 0;
  const results = await Promise.all(
    planned.map(async (plan) => {
      const { doc } = plan;
      const copies = await keepCopies(db, toArchive(plan, docs)).catch((error: unknown) => {
        log.error("turn.archive_threw", { error });
        return null;
      });
      const ops = copies ? plan.ops : plan.ops.filter((op) => op.op !== "archive");
      let notApplied = plan.ops.length - ops.length;
      let stillThere = new Set<string>();
      const result = await writeDoc(db, userId, doc, (current) => {
        const applied = applyToDoc(doc, current, ops, ctx);
        if (applied === "invalid") return "invalid";
        notApplied = plan.ops.length - applied.applied;
        const content = applied.content as Json;
        stillThere = new Set((copies ?? []).filter((c) => findItem(doc as ArchiveDoc, content, c.itemId)).map((c) => c.id));
        return applied.applied === 0 ? "missing" : content;
      }).catch((error: unknown) => {
        log.error("turn.write_threw", { error, doc });
        return "failed" as const;
      });
      // After "failed" nobody knows if the write landed, so the copies stay: at worst an item shows in
      // both places, and restoring it is safe.
      const notWritten = result === "conflict" || result === "invalid" || result === "missing";
      const extra = (copies ?? []).filter((c) => notWritten || (result === "ok" && stillThere.has(c.id)));
      await dropCopies(db, extra.map((c) => c.id)).catch((error: unknown) => log.warn("turn.archive_cleanup_threw", { error }));
      skipped += notApplied;
      return { doc, result, archived: result === "ok" ? (copies ?? []).length - extra.length : 0 };
    }),
  );
  const saved = results.filter((r) => r.result === "ok").map((r) => r.doc);
  const unsaved = results.filter((r) => r.result !== "ok" && r.result !== "missing").length;
  const archived = results.reduce((sum, r) => sum + r.archived, 0);
  return { saved, unsaved, dropped: dropped + skipped, archived };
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
