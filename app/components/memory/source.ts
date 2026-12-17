"use client";

import type { FollowupAction } from "@/lib/followups";
import { backend } from "@/lib/backend/browser";
import type { ArchiveDoc } from "@/lib/memory/archive";
import type { LearnedAction } from "@/lib/learning";
import type { IdeaAction } from "@/lib/memory/ideas";
import type { Item, MemoryDoc } from "@/lib/memory/docs";
import { photoCutoff } from "@/lib/photos/retention";

export type DocRow = { doc: MemoryDoc; content: Record<string, unknown>; version: number; updated_at: string };
export type ArchiveRow = { id: string; doc: ArchiveDoc; item: Item; archived_at: string };
export type Outcome = "ok" | "conflict" | "gone" | "invalid" | "signed_out" | "unavailable";
type ExportFile = { blob: Blob; name: string };

// Where "Mi memoria" reads and writes. The account keeps it in the backend; the demo keeps it in
// the browser (app/components/demo/source.ts) behind the same shape.
export type MemorySource = {
  load(): Promise<DocRow[]>;
  editItem(doc: MemoryDoc, id: string, changes: Record<string, string>): Promise<Outcome>;
  deleteItem(doc: MemoryDoc, id: string): Promise<Outcome>;
  // The person's OK to a weekly event kooki proposed (USER-FLOWS I2).
  confirmWeekly(id: string): Promise<Outcome>;
  // "Lo que aprendí de ti" (USER-FLOWS E1–E2): yes to a proposal, forget a learning or start it over.
  answerLearned(id: string, action: LearnedAction): Promise<Outcome>;
  // "Revisar ideas" (USER-FLOWS D): start with a parked idea, leave it for Saturday or archive it.
  reviewIdea(id: string, action: IdeaAction): Promise<Outcome>;
  // The "Ahora" card (USER-FLOWS I3b): a follow-up done, or back tomorrow, in one tap.
  settleFollowup(id: string, action: FollowupAction): Promise<Outcome>;
  // Fog mode (USER-FLOWS I8): profile_rules.low_energy.
  setLowEnergy(on: boolean): Promise<Outcome>;
  exportFile(): Promise<ExportFile | Outcome>;
  // What the assistant archived (soft delete): restore it or delete it for good.
  archive?: {
    load(): Promise<ArchiveRow[]>;
    restore(id: string): Promise<Outcome>;
    remove(id: string): Promise<Outcome>;
  };
  // The ids of the photos still kept (younger than the retention), so "Ver foto" shows only for those.
  // The demo keeps no photos.
  photos?(): Promise<ReadonlySet<string>>;
  // Where the profile is changed; the demo has no settings.
  settingsHref?: "/app/settings";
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
  confirmWeekly: (id) => send(`/api/memory/recurring/${id}`, { method: "POST" }),
  answerLearned: (id, action) =>
    send(`/api/learned/${id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action }),
    }),
  reviewIdea: (id, action) =>
    send(`/api/memory/ideas/${id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action }),
    }),
  settleFollowup: (id, action) =>
    send(`/api/memory/followups/${id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action }),
    }),
  setLowEnergy: (on) =>
    send("/api/memory/profile_rules", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ low_energy: on }),
    }),
  // A fetch rather than a plain link, so an ended session or a backend that doesn't answer shows a
  // notice instead of saving an error as the file.
  async exportFile() {
    try {
      const response = await fetch("/api/export");
      if (!response.ok) return outcome(response.status);
      const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "kooki-memory.json";
      return { blob: await response.blob(), name };
    } catch {
      return "unavailable";
    }
  },
  archive: {
    async load() {
      const { data, error } = await Promise.resolve(
        backend().from("archive_docs").select("id, doc, item, archived_at").order("archived_at", { ascending: false }),
      );
      if (error) throw new Error(error.code);
      return (data ?? []) as ArchiveRow[];
    },
    restore: (id) => send(`/api/memory/archive/${id}/restore`, { method: "POST" }),
    remove: (id) => send(`/api/memory/archive/${id}`, { method: "DELETE" }),
  },
  async photos() {
    const { data, error } = await Promise.resolve(backend().from("photos").select("id").gt("created_at", photoCutoff(new Date())));
    if (error) throw new Error(error.code);
    return new Set((data ?? []).map((row: { id: string }) => row.id));
  },
  settingsHref: "/app/settings",
};
