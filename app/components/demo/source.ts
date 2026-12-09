"use client";

import { localDate, resolveSeed } from "@/lib/demo/seed";
import { applyChanges, changeItem, MEMORY_DOCS, type ItemDoc, type MemoryDoc } from "@/lib/memory/docs";
import { DOC_SCHEMAS } from "@/lib/memory/schema";
import type { DocRow, MemorySource, Outcome } from "../memory/source";

// The demo's memory lives only in this browser: IndexedDB when it can, plain memory when it can't
// (some private modes). Nothing here talks to the backend, so the demo works with it paused.
// It reseeds each new day, so the relative dates of the seed stay fresh during the judging.

type State = { day: string; docs: DocRow[] };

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
function isState(value: unknown): value is State {
  if (typeof value !== "object" || value === null) return false;
  const { day, docs } = value as { day?: unknown; docs?: unknown };
  return (
    typeof day === "string" &&
    Array.isArray(docs) &&
    docs.every((row: Partial<DocRow>) => {
      const doc = row?.doc;
      return (MEMORY_DOCS as readonly unknown[]).includes(doc) && DOC_SCHEMAS[doc as MemoryDoc].safeParse(row.content).success;
    })
  );
}

async function read(locale: string): Promise<State | null> {
  const stored = (await run<unknown>("readonly", (store) => store.get(locale))) ?? fallback.get(locale);
  return isState(stored) ? stored : null;
}

async function write(locale: string, state: State): Promise<void> {
  fallback.set(locale, state);
  await run("readwrite", (store) => store.put(state, locale));
}

async function seed(locale: string): Promise<State> {
  const response = await fetch(`/demo/seed.${locale}.json`);
  if (!response.ok) throw new Error(`seed ${response.status}`);
  const now = new Date();
  const docs = resolveSeed(await response.json(), now);
  const updatedAt = now.toISOString();
  return {
    day: localDate(now),
    docs: MEMORY_DOCS.flatMap((doc) => {
      const content = docs[doc];
      return content ? [{ doc, content, version: 1, updated_at: updatedAt }] : [];
    }),
  };
}

export type DemoSource = MemorySource & { reset(): Promise<void> };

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

  // Same rules as the server (app/api/memory/[doc]/[id]): change one item, validate the whole document.
  async function change(doc: MemoryDoc, id: string, edit: Parameters<typeof changeItem>[3]): Promise<Outcome> {
    if (doc === "profile_rules") return "gone";
    const state = await current();
    const row = state.docs.find((r) => r.doc === doc);
    const next = row && changeItem(doc as ItemDoc, row.content, id, edit);
    if (!row || !next) return "gone";
    const valid = DOC_SCHEMAS[doc].safeParse(next);
    if (!valid.success) return "invalid";
    const updated = { ...row, content: valid.data as Record<string, unknown>, version: row.version + 1, updated_at: new Date().toISOString() };
    await write(locale, { ...state, docs: state.docs.map((r) => (r.doc === doc ? updated : r)) });
    return "ok";
  }

  return {
    load: async () => (await current()).docs,
    editItem: (doc, id, changes) => change(doc, id, (item) => applyChanges(doc as ItemDoc, item, changes)),
    deleteItem: (doc, id) => change(doc, id, () => null),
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
