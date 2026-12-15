import type { UserBackend } from "@/lib/auth/server";
import type { ModelDoc, StateUpdate } from "@/lib/ai/apply-turn";
import { log } from "@/lib/log";
import { applyToDoc, planUpdates, type ApplyContext } from "@/lib/memory/apply";
import { findItem, type ArchiveDoc, type ArchivedItem } from "@/lib/memory/archive";
import { changeItem, type ItemDoc, type MemoryDoc } from "@/lib/memory/docs";
import { DOC_SCHEMAS, parseDocs, type LoadedDocs } from "@/lib/memory/schema";
import { hasConsented } from "@/lib/memory/profile";
import { makeRoom } from "@/lib/memory/room";
import { writeDoc } from "@/lib/memory/write";
import { toArchive } from "@/lib/turn-result";

// The steps of POST /api/turn around the model call that touch the database (CLAUDE §6, kooki-memoria).
// The pure ones are in lib/turn-result.ts.

type Json = Record<string, unknown>;

// The person's documents (all, or only the ones a route needs), each validated again (parseDocs).
async function loadDocs(db: UserBackend, only?: readonly MemoryDoc[]): Promise<LoadedDocs> {
  const query = db.from("memory_docs").select("doc, content");
  const { data, error } = await (only ? query.in("doc", [...only]) : query);
  if (error) throw new Error(error.code ?? "read_failed");
  const { docs, skipped } = parseDocs((data ?? []) as { doc: string; content: unknown }[]);
  if (skipped > 0) log.warn("turn.docs_skipped", { skipped });
  return docs;
}

// The documents of a person who gave both consents for the current privacy notice (with profile_rules,
// written by onboarding), or null when they still have to (403 consent_required).
export async function loadConsentedDocs(db: UserBackend, only?: readonly Exclude<MemoryDoc, "profile_rules">[]): Promise<LoadedDocs | null> {
  const consent = await db.from("consents").select("adult_confirmed_at, sensitive_consent_at, privacy_version").maybeSingle();
  if (consent.error) throw new Error(consent.error.code ?? "consent_read_failed");
  if (!hasConsented(consent.data)) return null;
  const docs = await loadDocs(db, only && ["profile_rules", ...only]);
  return docs.profile_rules ? docs : null;
}

// `written` holds the content each saved document ended up with.
export type SaveResult = { saved: ModelDoc[]; unsaved: number; dropped: number; archived: number; written: Partial<Record<ModelDoc, unknown>> };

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
    planned.map(async (given) => {
      const { doc } = given;
      // A full document first files its oldest items in Archived (lib/memory/room.ts).
      const room = makeRoom(given, docs[doc], ctx);
      const plan = { doc, ops: [...room.map((id) => ({ op: "archive" as const, id, data: {} })), ...given.ops] };
      if (room.length > 0) log.info("turn.made_room", { doc, archived: room.length });
      const copies = await keepCopies(db, toArchive(plan, docs)).catch((error: unknown) => {
        log.error("turn.archive_threw", { error });
        return null;
      });
      const ops = copies ? plan.ops : plan.ops.filter((op) => op.op !== "archive");
      let notApplied = plan.ops.length - ops.length;
      let stillThere = new Set<string>();
      let written: unknown;
      const result = await writeDoc(db, userId, doc, (current) => {
        const applied = applyToDoc(doc, current, ops, ctx);
        if (applied === "invalid") return "invalid";
        notApplied = plan.ops.length - applied.applied;
        const content = applied.content as Json;
        stillThere = new Set((copies ?? []).filter((c) => findItem(doc as ArchiveDoc, content, c.itemId)).map((c) => c.id));
        written = content;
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
      return { doc, result, written, archived: result === "ok" ? (copies ?? []).length - extra.length : 0 };
    }),
  );
  const saved = results.filter((r) => r.result === "ok").map((r) => r.doc);
  const unsaved = results.filter((r) => r.result !== "ok" && r.result !== "missing").length;
  const archived = results.reduce((sum, r) => sum + r.archived, 0);
  const written = Object.fromEntries(results.filter((r) => r.result === "ok").map((r) => [r.doc, r.written]));
  return { saved, unsaved, dropped: dropped + skipped, archived, written };
}

// Files items of one document in Archived outside a turn (the restart, lib/restart.ts), with the same
// soft delete: the copies first, then the document without the items. `pick` chooses them, and runs
// again on the content read inside the write, so an item changed meanwhile on another device (marked
// done, put off) stays. Returns how many landed.
export async function archiveItems(
  db: UserBackend,
  userId: string,
  doc: ArchiveDoc,
  content: Json,
  pick: (content: Json) => readonly string[],
): Promise<number> {
  const items = pick(content).flatMap((id) => {
    const found = findItem(doc, content, id);
    return found ? [{ doc, place: found.place, item: found.item }] : [];
  });
  const copies = await keepCopies(db, items).catch((error: unknown) => {
    log.error("turn.archive_threw", { error });
    return null;
  });
  if (!copies || copies.length === 0) return 0;
  let removed = new Set<string>();
  const result = await writeDoc(db, userId, doc, (current) => {
    if (!current) return "missing";
    let next: Json = current;
    removed = new Set();
    const still = new Set(pick(current));
    for (const { itemId } of copies.filter((c) => still.has(c.itemId))) {
      const changed = changeItem(doc as ItemDoc, next, itemId, () => null);
      if (changed) {
        next = changed;
        removed.add(itemId);
      }
    }
    if (removed.size === 0) return "missing";
    const valid = DOC_SCHEMAS[doc].safeParse(next);
    return valid.success ? (valid.data as Json) : "invalid";
  }).catch((error: unknown) => {
    log.error("turn.write_threw", { error, doc });
    return "failed" as const;
  });
  // As in saveUpdates: after "failed" the copies stay; otherwise only the items that left the document.
  const extra = result === "failed" ? [] : copies.filter((c) => result !== "ok" || !removed.has(c.itemId));
  await dropCopies(db, extra.map((c) => c.id)).catch((error: unknown) => log.warn("turn.archive_cleanup_threw", { error }));
  return result === "ok" ? copies.length - extra.length : 0;
}

// Whether any saved document points at the photo stored for this turn (a meal or a flyer's event).
export function keepsPhoto(written: SaveResult["written"], key: string): boolean {
  const meals = Object.values((written.nutrition_log as LoadedDocs["nutrition_log"])?.days ?? {}).flatMap((day) => day.meals);
  const events = (written.calendar_context as LoadedDocs["calendar_context"])?.events ?? [];
  return [...meals, ...events].some((item) => item.photo_key === key);
}

