// The memory documents (SPEC §5) and where each keeps its items. No zod here: "Mi memoria" in the
// browser uses it too. The server validates every write with ./schema.

export const MEMORY_DOCS = [
  "profile_rules",
  "groceries",
  "household",
  "family",
  "followups",
  "nutrition_log",
  "calendar_context",
  "parking_lot",
  "learned",
] as const;
export type MemoryDoc = (typeof MEMORY_DOCS)[number];
export type ItemDoc = Exclude<MemoryDoc, "profile_rules">;

type Json = Record<string, unknown>;
export type Item = Json & { id: string };

// The text fields a person can correct from "Mi memoria". Everything else is computed by code
// (cycles, statuses, dates) or written by the server (learned), so it can only be deleted.
export const EDITABLE: Record<ItemDoc, readonly string[]> = {
  groceries: ["name"],
  household: ["name"],
  family: ["nickname"],
  followups: ["topic", "contact"],
  nutrition_log: ["label", "time"],
  calendar_context: ["title", "date", "start"],
  parking_lot: ["text"],
  learned: [],
};

// The most characters each editable field holds, as DOC_SCHEMAS in schema.ts allows: "Mi memoria" stops
// typing there and says so, instead of letting a correction fail on save.
export const EDIT_MAX: Record<string, number> = {
  name: 60,
  nickname: 30,
  topic: 80,
  contact: 60,
  label: 60,
  time: 5,
  title: 80,
  date: 10,
  start: 5,
  text: 280,
};

// Top-level arrays of items per document. nutrition_log nests its meals by day instead.
const LISTS: Record<Exclude<ItemDoc, "nutrition_log">, readonly string[]> = {
  groceries: ["items"],
  household: ["chores"],
  family: ["members"],
  followups: ["items"],
  calendar_context: ["events", "recurring"],
  parking_lot: ["ideas"],
  learned: ["items"],
};

export function isItem(value: unknown): value is Item {
  return typeof value === "object" && value !== null && typeof (value as Json).id === "string";
}

function arrayAt(parent: unknown, key: string): unknown[] {
  if (typeof parent !== "object" || parent === null) return [];
  const value = (parent as Json)[key];
  return Array.isArray(value) ? value : [];
}

// Every array that holds items in this document, where it is (the key, or the day for a meal) and a
// way to put a changed copy back.
type List = { place: string; items: unknown[]; replace: (next: unknown[]) => Json };

export function lists(doc: ItemDoc, content: Json): List[] {
  if (doc === "nutrition_log") {
    const days = typeof content.days === "object" && content.days !== null ? (content.days as Json) : {};
    return Object.keys(days).map((day) => ({
      place: day,
      items: arrayAt(days[day], "meals"),
      replace: (meals) => ({ ...content, days: { ...days, [day]: { ...(days[day] as Json), meals } } }),
    }));
  }
  return LISTS[doc].map((key) => ({
    place: key,
    items: arrayAt(content, key),
    replace: (next) => ({ ...content, [key]: next }),
  }));
}

export function listItems(doc: ItemDoc, content: Json): Item[] {
  return lists(doc, content).flatMap(({ items }) => items.filter(isItem));
}

// Returns the document with the item changed (or removed when change gives null), or null when no
// item has that id. The input is never mutated.
export function changeItem(
  doc: ItemDoc,
  content: Json,
  id: string,
  change: (item: Item) => Item | null,
): Json | null {
  for (const { items, replace } of lists(doc, content)) {
    const index = items.findIndex((item) => isItem(item) && item.id === id);
    if (index === -1) continue;
    const next = change(items[index] as Item);
    // filter/map rather than toSpliced/with, which older iPhones (iOS 15) lack.
    return replace(next === null ? items.filter((_, i) => i !== index) : items.map((item, i) => (i === index ? next : item)));
  }
  return null;
}

// A correction from "Mi memoria": only the fields EDITABLE allows, and only ones the item already has
// (a recurring event has no date). A meal's calorie estimate was about the old text, so it goes with it.
// The caller validates the whole document afterwards.
export function applyChanges(doc: ItemDoc, item: Item, changes: Record<string, string | undefined>): Item {
  const next = { ...item };
  for (const [field, value] of Object.entries(changes)) {
    if (value !== undefined && EDITABLE[doc].includes(field) && field in item) next[field] = value;
  }
  if (doc === "nutrition_log" && next.label !== item.label) delete next.kcal_est;
  return next;
}

// The person's tap on a weekly event kooki proposed (USER-FLOWS I2): from then on it counts in the
// day's agenda, free time and clashes. Only a recurring event can be confirmed; null when there's no
// such event. Confirming twice changes nothing.
export function confirmWeekly(content: Json, id: string): Json | null {
  const recurring = arrayAt(content, "recurring");
  if (!recurring.some((item) => isItem(item) && item.id === id)) return null;
  return { ...content, recurring: recurring.map((item) => (isItem(item) && item.id === id ? { ...item, status: "active" } : item)) };
}
