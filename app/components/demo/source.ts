"use client";

import { MODEL_DOCS, type ModelDoc } from "@/lib/ai/apply-turn";
import { localDate, resolveSeed, seedEvents, type SeedDocs } from "@/lib/demo/seed";
import { answerLearned, learn, storedLearned, type LearnedKey } from "@/lib/learning";
import { EMPTY } from "@/lib/memory/apply";
import { ARCHIVE_DOCS, findItem, restoreItem, type ArchivedItem } from "@/lib/memory/archive";
import { applyChanges, changeItem, confirmWeekly, isItem, MEMORY_DOCS, type ItemDoc, type MemoryDoc } from "@/lib/memory/docs";
import { settleFollowup, type FollowupAction } from "@/lib/followups";
import { postpone, type IdeaAction } from "@/lib/memory/ideas";
import { DOC_SCHEMAS, parseDocs, type LoadedDocs } from "@/lib/memory/schema";
import type { ArchiveRow, DocRow, MemorySource, Outcome } from "../memory/source";

// The demo's memory lives only in this browser: IndexedDB when it can, plain memory when it can't
// (some private modes). Nothing here talks to the backend, so the demo works with it paused.
// It reseeds each new day, so the relative dates of the seed stay fresh during the judging.

// What the assistant archived in the demo stays here too, like archive_docs for an account.
type Archived = ArchiveRow & { place: string };
type State = { day: string; docs: DocRow[]; archived: Archived[] };

const MAX_ARCHIVED = 500;

// Fixed ids for Alex's learnings: the screens of the demo can seed it at the same moment, and an answer
// must find the learning whichever seed was kept.
const DEMO_LEARNED_IDS: Record<LearnedKey, string> = {
  push_hour: "3a1f6c2e-8b4d-4e7a-9c15-2f6d8e0b4a71",
  hint_weights: "7c9e2d14-5f3a-4b86-a1d0-6e8f3c2b9d05",
  step_minutes: "b2e4c6a8-1d3f-4a5b-8c7d-9e0f1a2b3c4d",
  meal_times: "c3f5d7b9-2e4a-4b6c-9d8e-0f1a2b3c4d5e",
  followup_hours: "d4a6e8c0-3f5b-4c7d-8e9f-1a2b3c4d5e6f",
};

const DB_NAME = "kooki-demo";
const STORE = "state";
const fallback = new Map<string, State>();

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    return await new Promise<T | null>((resolve) => {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    });
  } finally {
    db.close();
  }
}

// Anyone using this browser can change what IndexedDB holds: anything that doesn't fit is treated as
// missing, so the demo seeds itself again instead of breaking.
function isArchived(row: Partial<Archived>): boolean {
  return (
    typeof row?.id === "string" &&
    (ARCHIVE_DOCS as readonly unknown[]).includes(row.doc) &&
    typeof row.place === "string" &&
    isItem(row.item) &&
    typeof row.archived_at === "string"
  );
}

function isState(value: unknown): value is State {
  if (typeof value !== "object" || value === null) return false;
  const { day, docs, archived } = value as { day?: unknown; docs?: unknown; archived?: unknown };
  return (
    typeof day === "string" &&
    Array.isArray(docs) &&
    docs.every((row: Partial<DocRow>) => {
      const doc = row?.doc;
      return (MEMORY_DOCS as readonly unknown[]).includes(doc) && DOC_SCHEMAS[doc as MemoryDoc].safeParse(row.content).success;
    }) &&
    (archived === undefined || (Array.isArray(archived) && archived.every(isArchived)))
  );
}

async function read(locale: string): Promise<State | null> {
  const stored = (await run<unknown>("readonly", (store) => store.get(locale))) ?? fallback.get(locale);
  // A demo stored before the archive existed has none yet.
  return isState(stored) ? { ...stored, archived: stored.archived ?? [] } : null;
}

async function write(locale: string, state: State): Promise<void> {
  fallback.set(locale, state);
  await run("readwrite", (store) => store.put(state, locale));
}

async function seed(locale: string): Promise<State> {
  const response = await fetch(`/demo/seed.${locale}.json`);
  if (!response.ok) throw new Error(`seed ${response.status}`);
  const now = new Date();
  const raw: unknown = await response.json();
  const docs: SeedDocs = resolveSeed(raw, now);
  // Alex's learnings, worked out from the seed's events as kooki does for an account when it opens.
  const loaded = parseDocs(Object.entries(docs).map(([doc, content]) => ({ doc, content }))).docs;
  docs.learned = learn({ events: seedEvents(raw, now), docs: loaded, learned: undefined, at: now, newId: (key) => DEMO_LEARNED_IDS[key] });
  const updatedAt = now.toISOString();
  return {
    day: localDate(now),
    docs: MEMORY_DOCS.flatMap((doc) => {
      const content = docs[doc];
      return content ? [{ doc, content, version: 1, updated_at: updatedAt }] : [];
    }),
    archived: [],
  };
}

export type DemoSource = MemorySource & {
  reset(): Promise<void>;
  // The documents a turn reads, and where its result lands: the documents as the server (or the scripted
  // reply) left them, and the items it archived.
  turnDocs(): Promise<LoadedDocs>;
  saveTurn(written: Partial<Record<ModelDoc, unknown>>, archived: readonly ArchivedItem[]): Promise<void>;
};

export function demoSource(locale: string): DemoSource {
  async function current(): Promise<State> {
    const stored = await read(locale);
    if (stored && stored.day === localDate(new Date())) return stored;
    try {
      const fresh = await seed(locale);
      await write(locale, fresh);
      return fresh;
    } catch (error) {
      // Offline on a new day: yesterday's demo is better than none.
      if (stored) return stored;
      throw error;
    }
  }

  // Same rules as the server (app/api/memory/[doc]/[id], recurring/[id] and profile_rules): change the
  // document, validate all of it. "Mi memoria" never edits the profile; only fog mode does.
  const update = (doc: MemoryDoc, build: (content: Record<string, unknown>) => Record<string, unknown> | null) =>
    doc === "profile_rules" ? Promise.resolve<Outcome>("gone") : rewrite(doc, build);

  async function rewrite(doc: MemoryDoc, build: (content: Record<string, unknown>) => Record<string, unknown> | null): Promise<Outcome> {
    const state = await current();
    const row = state.docs.find((r) => r.doc === doc);
    const next = row && build(row.content);
    if (!row || !next) return "gone";
    const valid = DOC_SCHEMAS[doc].safeParse(next);
    if (!valid.success) return "invalid";
    const updated = { ...row, content: valid.data as Record<string, unknown>, version: row.version + 1, updated_at: new Date().toISOString() };
    await write(locale, { ...state, docs: state.docs.map((r) => (r.doc === doc ? updated : r)) });
    return "ok";
  }

  const change = (doc: MemoryDoc, id: string, edit: Parameters<typeof changeItem>[3]) =>
    update(doc, (content) => changeItem(doc as ItemDoc, content, id, edit));

  // Same rules as POST /api/memory/archive/[id]/restore: put the item back, then drop it from the archive.
  async function restore(id: string): Promise<Outcome> {
    const state = await current();
    const row = state.archived.find((r) => r.id === id);
    if (!row) return "gone";
    const docRow = state.docs.find((r) => r.doc === row.doc);
    const next = restoreItem(row.doc, docRow?.content ?? (EMPTY[row.doc] as Record<string, unknown>), row.place, row.item);
    if (next === null) return "invalid";
    const archived = state.archived.filter((r) => r.id !== id);
    if (next === "present") {
      await write(locale, { ...state, archived });
      return "ok";
    }
    const valid = DOC_SCHEMAS[row.doc].safeParse(next);
    if (!valid.success) return "invalid";
    const content = valid.data as Record<string, unknown>;
    const updatedAt = new Date().toISOString();
    const docs = docRow
      ? state.docs.map((r) => (r.doc === row.doc ? { ...r, content, version: r.version + 1, updated_at: updatedAt } : r))
      : [...state.docs, { doc: row.doc, content, version: 1, updated_at: updatedAt }];
    await write(locale, { ...state, docs, archived });
    return "ok";
  }

  // Same rules as POST /api/memory/ideas/[id]: keep it until Saturday, or file it in Archived.
  async function reviewIdea(id: string, action: IdeaAction): Promise<Outcome> {
    if (action !== "archive") {
      return update("parking_lot", (content) => {
        const parked = DOC_SCHEMAS.parking_lot.safeParse(content);
        // The demo's day is this browser's, as for its seed.
        return parked.success ? postpone(parked.data, id, localDate(new Date())) : null;
      });
    }
    const state = await current();
    const row = state.docs.find((r) => r.doc === "parking_lot");
    const found = row && findItem("parking_lot", row.content, id);
    const next = found && changeItem("parking_lot", row.content, id, () => null);
    if (!row || !found || !next) return "gone";
    const valid = DOC_SCHEMAS.parking_lot.safeParse(next);
    if (!valid.success) return "invalid";
    const at = new Date().toISOString();
    const updated = { ...row, content: valid.data as Record<string, unknown>, version: row.version + 1, updated_at: at };
    const copy = { id: crypto.randomUUID(), doc: "parking_lot" as const, place: found.place, item: found.item, archived_at: at };
    await write(locale, {
      ...state,
      docs: state.docs.map((r) => (r.doc === "parking_lot" ? updated : r)),
      archived: [...state.archived, copy].slice(-MAX_ARCHIVED),
    });
    return "ok";
  }

  // Same rules as POST /api/memory/followups/[id], on Alex's own time zone and start-of-day hour.
  async function settle(id: string, action: FollowupAction): Promise<Outcome> {
    const rules = parseDocs((await current()).docs).docs.profile_rules;
    const tz = rules?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    return update("followups", (content) => {
      const parsed = DOC_SCHEMAS.followups.safeParse(content);
      return parsed.success ? settleFollowup(parsed.data, id, action, new Date(), tz, rules?.day_start_hour ?? null) : null;
    });
  }

  return {
    load: async () => (await current()).docs,
    reviewIdea,
    settleFollowup: settle,
    archive: {
      load: async () => [...(await current()).archived].reverse(),
      restore,
      async remove(id) {
        const state = await current();
        if (!state.archived.some((r) => r.id === id)) return "gone";
        await write(locale, { ...state, archived: state.archived.filter((r) => r.id !== id) });
        return "ok";
      },
    },
    async turnDocs() {
      const { docs } = await current();
      return Object.fromEntries(docs.map((r) => [r.doc, r.content])) as LoadedDocs;
    },
    async saveTurn(written, archived) {
      const state = await current();
      const updatedAt = new Date().toISOString();
      const docs = [...state.docs];
      for (const [doc, content] of Object.entries(written) as [ModelDoc, unknown][]) {
        // The server's answer is checked like anything else read into the demo.
        if (!MODEL_DOCS.includes(doc)) continue;
        const valid = DOC_SCHEMAS[doc].safeParse(content);
        if (!valid.success) continue;
        const index = docs.findIndex((r) => r.doc === doc);
        const row = { doc, content: valid.data as Record<string, unknown>, version: (docs[index]?.version ?? 0) + 1, updated_at: updatedAt };
        if (index === -1) docs.push(row);
        else docs[index] = row;
      }
      const copies = archived
        .map((a) => ({ id: crypto.randomUUID(), doc: a.doc, place: a.place, item: a.item, archived_at: updatedAt }))
        .filter(isArchived);
      await write(locale, { ...state, docs, archived: [...state.archived, ...copies].slice(-MAX_ARCHIVED) });
    },
    editItem: (doc, id, changes) => change(doc, id, (item) => applyChanges(doc as ItemDoc, item, changes)),
    deleteItem: (doc, id) => change(doc, id, () => null),
    confirmWeekly: (id) => update("calendar_context", (content) => confirmWeekly(content, id)),
    setLowEnergy: (on) => rewrite("profile_rules", (content) => ({ ...content, low_energy: on })),
    // Same rules as POST /api/learned/[id]; nothing is recorded.
    answerLearned: (id, action) => update("learned", (content) => answerLearned(storedLearned(content), id, action, new Date())),
    async exportFile() {
      const { docs } = await current();
      const exportedAt = new Date().toISOString();
      const body = JSON.stringify({ app: "kooki", demo: true, exported_at: exportedAt, memory: docs }, null, 2);
      return { blob: new Blob([body], { type: "application/json" }), name: `kooki-demo-memory-${exportedAt.slice(0, 10)}.json` };
    },
    async reset() {
      await write(locale, await seed(locale));
    },
  };
}
