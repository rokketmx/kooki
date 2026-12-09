import { changeItem, isItem, lists, type Item } from "./docs";

// Soft delete (DECISIONS 2026-12-09): what the assistant archives is copied to archive_docs, with the
// list it came from, so "Mi memoria" can put it back. No zod here: "Mi memoria" in the browser uses it.

export const ARCHIVE_DOCS = [
  "groceries",
  "household",
  "family",
  "followups",
  "nutrition_log",
  "calendar_context",
  "parking_lot",
] as const;
export type ArchiveDoc = (typeof ARCHIVE_DOCS)[number];

type Json = Record<string, unknown>;
export type ArchivedItem = { doc: ArchiveDoc; place: string; item: Item };

// The item with this id and the list it sits in, or null when the document has no such item.
export function findItem(doc: ArchiveDoc, content: Json, id: string): { place: string; item: Item } | null {
  for (const { place, items } of lists(doc, content)) {
    const item = items.find((i): i is Item => isItem(i) && i.id === id);
    if (item) return { place, item };
  }
  return null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// The document with the item back in its list. "present": it's there already (a restore that ran
// twice, or an archive whose document write failed), so nothing changes. null: the place isn't a list
// of this document. The caller validates the whole document afterwards.
export function restoreItem(doc: ArchiveDoc, content: Json, place: string, item: Item): Json | "present" | null {
  if (changeItem(doc, content, item.id, (i) => i)) return "present";
  if (doc === "nutrition_log") {
    if (!DAY.test(place)) return null;
    const days = typeof content.days === "object" && content.days !== null ? (content.days as Json) : {};
    const meals = Array.isArray((days[place] as Json | undefined)?.meals) ? ((days[place] as Json).meals as unknown[]) : [];
    return { ...content, days: { ...days, [place]: { meals: [...meals, item] } } };
  }
  const list = lists(doc, content).find((l) => l.place === place);
  return list ? list.replace([...list.items, item]) : null;
}
