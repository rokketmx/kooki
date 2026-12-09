"use client";

import { backend } from "@/lib/backend/browser";
import type { MemoryDoc } from "@/lib/memory/docs";

export type DocRow = { doc: MemoryDoc; content: Record<string, unknown>; version: number; updated_at: string };
export type Outcome = "ok" | "conflict" | "gone" | "invalid" | "signed_out" | "unavailable";

// Where "Mi memoria" reads and writes. The account keeps it in the backend; the demo (H1d) will keep
// it in IndexedDB behind the same shape.
export type MemorySource = {
  load(): Promise<DocRow[]>;
  editItem(doc: MemoryDoc, id: string, changes: Record<string, string>): Promise<Outcome>;
  deleteItem(doc: MemoryDoc, id: string): Promise<Outcome>;
  exportHref: string;
};

function outcome(status: number): Outcome {
  if (status >= 200 && status < 300) return "ok";
  if (status === 401) return "signed_out";
  if (status === 404) return "gone";
  if (status === 409) return "conflict";
  if (status === 400) return "invalid";
  return "unavailable";
}

async function send(path: string, init: RequestInit): Promise<Outcome> {
  try {
    return outcome((await fetch(path, init)).status);
  } catch {
    return "unavailable";
  }
}

// Reads straight from the Data API as the signed-in person (row level security), so the screen needs
// no server rendering; writes go through /api/memory, which validates them.
export const accountSource: MemorySource = {
  async load() {
    const { data, error } = await Promise.resolve(
      backend().from("memory_docs").select("doc, content, version, updated_at").order("doc"),
    );
    if (error) throw new Error(error.code);
    return (data ?? []) as DocRow[];
  },
  editItem: (doc, id, changes) =>
    send(`/api/memory/${doc}/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ changes }),
    }),
  deleteItem: (doc, id) => send(`/api/memory/${doc}/${id}`, { method: "DELETE" }),
  exportHref: "/api/export",
};
