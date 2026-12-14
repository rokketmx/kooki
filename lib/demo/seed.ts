import type { EventType, LearnEvent } from "@/lib/learning";
import { MEMORY_DOCS, type MemoryDoc } from "@/lib/memory/docs";

// The demo seed (public/demo/seed.<locale>.json) keeps its dates relative, so the demo looks fresh on
// any day of the judging. Tokens, as whole strings (object keys included, for nutrition_log.days):
//   "@days:-16"   → the local date 16 days ago (YYYY-MM-DD)
//   "@weekday:5"  → the next Friday, today included (1 = Monday … 7 = Sunday)
//   "@hours:-26"  → the instant 26 hours ago (ISO 8601)
//   "@minutes:25" → the local time in 25 minutes (HH:MM)

// Up to four digits: enough for ten years either way, and never an invalid date.
const TOKEN = /^@(days|weekday|hours|minutes):([+-]?\d{1,4})$/;
const MINUTE = 60_000;

const pad = (n: number) => String(n).padStart(2, "0");

export function localDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function resolveToken(value: string, now: Date): string {
  const match = TOKEN.exec(value);
  if (!match) return value;
  const n = Number(match[2]);
  const at = new Date(now);
  switch (match[1]) {
    case "days":
      at.setDate(at.getDate() + n);
      return localDate(at);
    case "weekday": {
      const today = at.getDay() || 7;
      at.setDate(at.getDate() + ((n - today + 7) % 7));
      return localDate(at);
    }
    case "hours":
      return new Date(Math.floor(now.getTime() / MINUTE) * MINUTE + n * 60 * MINUTE).toISOString();
    default:
      at.setMinutes(at.getMinutes() + n);
      return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  }
}

function resolve(value: unknown, now: Date): unknown {
  if (typeof value === "string") return resolveToken(value, now);
  if (Array.isArray(value)) return value.map((item) => resolve(item, now));
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [resolveToken(key, now), resolve(item, now)]));
  }
  return value;
}

export type SeedDocs = Partial<Record<MemoryDoc, Record<string, unknown>>>;

// The seed's documents with every token turned into a real date. Unknown documents are dropped.
export function resolveSeed(seed: unknown, now: Date): SeedDocs {
  const docs = (typeof seed === "object" && seed !== null ? (seed as { docs?: unknown }).docs : null) ?? {};
  const out: SeedDocs = {};
  for (const doc of MEMORY_DOCS) {
    const content = (docs as Record<string, unknown>)[doc];
    if (typeof content === "object" && content !== null) out[doc] = resolve(content, now) as Record<string, unknown>;
  }
  return out;
}

// What the demo learns from: the seed's `events` (kind and time only, like interaction_events), so
// "Lo que aprendí de ti" works out Alex's learnings in the browser with the same code as an account.
// Anything that doesn't look like an event is dropped.
const SEED_EVENT_TYPES: readonly EventType[] = ["app_open", "capture", "hint_shown", "hint_accepted", "hint_dismissed", "breakdown_requested", "breakdown_first_step_only", "meal_logged"];

export function seedEvents(seed: unknown, now: Date): LearnEvent[] {
  const events = typeof seed === "object" && seed !== null ? (seed as { events?: unknown }).events : null;
  if (!Array.isArray(events)) return [];
  return events.flatMap((event: unknown) => {
    if (typeof event !== "object" || event === null) return [];
    const { type, hint_type: hint, at } = event as Record<string, unknown>;
    if (!SEED_EVENT_TYPES.includes(type as EventType) || typeof at !== "string") return [];
    const when = resolveToken(at, now);
    if (!Number.isFinite(Date.parse(when))) return [];
    return [{ type: type as EventType, hint_type: typeof hint === "string" ? hint : null, at: when }];
  });
}
