import { describe, expect, it } from "vitest";
import type { LoadedDocs } from "./memory/schema";
import type { LocalNow } from "./time";
import { todayCard } from "./today";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
// Monday 14 Dec 2026, 7:30 (USER-FLOWS I3).
const NOW: LocalNow = { date: "2026-12-14", minutes: 7 * 60 + 30, weekday: 1 };

type Calendar = NonNullable<LoadedDocs["calendar_context"]>;
const weekly = (n: number, title: string, start: string, more: Partial<Calendar["recurring"][number]> = {}): Calendar["recurring"][number] => ({
  id: ID(n), title, days: [1, 2, 3, 4, 5], start, kind: "school", leave_minutes: 20, bring: [], status: "active", ...more,
});
const pickup = weekly(1, "Salida", "14:00");
const swimming = weekly(2, "Natación", "17:00", { days: [1, 3], member_id: ID(9), bring: ["goggles", "toalla"], leave_minutes: 15 });
const whites = { id: ID(5), name: "Ropa blanca", history: ["2026-12-01", "2026-12-04", "2026-12-07", "2026-12-10"], avg_cycle_days: 3, status: "ok" as const };
const docs: LoadedDocs = {
  family: { members: [{ id: ID(9), nickname: "Sofi" }] },
  calendar_context: { events: [], recurring: [pickup, swimming] },
  household: { chores: [whites] },
};

describe("todayCard", () => {
  it("shows only the next thing ahead and one thing to sort out in fog mode", () => {
    const profile_rules = { low_energy: true } as NonNullable<LoadedDocs["profile_rules"]>;
    expect(todayCard({ ...docs, profile_rules }, NOW)).toEqual([
      { kind: "event", title: "Salida", start: "14:00", leave_at: "13:40", member: null, bring: [] },
      { kind: "chore", name: "Ropa blanca", last: "2026-12-10" },
    ]);
  });

  it("says what's ahead today, when to leave and what to bring, then the chore whose turn it is", () => {
    expect(todayCard(docs, NOW)).toEqual([
      { kind: "event", title: "Salida", start: "14:00", leave_at: "13:40", member: null, bring: [] },
      { kind: "event", title: "Natación", start: "17:00", leave_at: "16:45", member: "Sofi", bring: ["goggles", "toalla"] },
      { kind: "chore", name: "Ropa blanca", last: "2026-12-10" },
    ]);
  });

  it("leaves out what has already started or should have, and weekly events still waiting for a tap", () => {
    const later = { ...NOW, minutes: 13 * 60 + 45 };
    const proposed = { ...docs, calendar_context: { events: [], recurring: [pickup, { ...swimming, status: "proposed" as const }] } };
    expect(todayCard(proposed, later).filter((line) => line.kind === "event")).toEqual([]);
  });

  it("puts a fee due today or tomorrow before a chore, and forgets one whose date has passed", () => {
    const fee = (due: string, paid = false) => ({
      id: ID(3), date: "2026-12-18", start: "09:00", title: "Festival", kind: "school" as const, source: "flyer" as const,
      payment: { amount: 150, due, paid },
    });
    const withFee = (event: ReturnType<typeof fee>) => ({ ...docs, calendar_context: { events: [event], recurring: [] } });
    expect(todayCard(withFee(fee("2026-12-15")), NOW)).toEqual([{ kind: "payment", title: "Festival", amount: 150, in_days: 1 }]);
    expect(todayCard(withFee(fee("2026-12-16")), NOW)).toEqual([{ kind: "chore", name: "Ropa blanca", last: "2026-12-10" }]);
    expect(todayCard(withFee(fee("2026-12-13")), NOW)).toEqual([{ kind: "chore", name: "Ropa blanca", last: "2026-12-10" }]);
    expect(todayCard(withFee(fee("2026-12-14", true)), NOW)).toEqual([{ kind: "chore", name: "Ropa blanca", last: "2026-12-10" }]);
  });

  it("shows at most two events and three lines, and nothing when there's nothing to say", () => {
    const busy = { ...docs, calendar_context: { events: [], recurring: [pickup, swimming, weekly(4, "Inglés", "18:30")] } };
    expect(todayCard(busy, NOW).map((line) => line.kind)).toEqual(["event", "event", "chore"]);
    expect(todayCard({}, NOW)).toEqual([]);
    const notYet = { household: { chores: [{ ...whites, history: ["2026-12-10", "2026-12-13"] }] } };
    expect(todayCard(notYet, NOW)).toEqual([]);
  });
});
