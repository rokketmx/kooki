import { describe, expect, it } from "vitest";
import { clashKey, findClashes } from "./clashes";
import type { DocData } from "./memory/schema";
import type { LocalNow } from "./time";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
// Wednesday 9 Dec 2026; Friday is the 11th.
const at = (clock: string, date = "2026-12-09"): LocalNow => {
  const [h, m] = clock.split(":").map(Number);
  return { date, minutes: h * 60 + m, weekday: 3 };
};

const pickup = { id: ID(1), title: "Salida de Mateo", days: [5], start: "13:00", kind: "school" as const, leave_minutes: 20, bring: [] };

function calendar(events: DocData["calendar_context"]["events"], recurring: DocData["calendar_context"]["recurring"] = [pickup]) {
  return { events, recurring };
}

const meeting = (id: number, date: string, start: string | null) => ({
  id: ID(id),
  date,
  start,
  title: "Junta",
  kind: "meeting" as const,
  source: "text" as const,
});

describe("findClashes", () => {
  it("finds a one-off meeting inside the block of a weekly pickup, counting the time to go and come back", () => {
    // Pickup at 13:00 with 20 min to leave: 12:40 to 13:50. A meeting at 13:30 falls inside.
    expect(findClashes(calendar([meeting(2, "2026-12-11", "13:30")]), at("08:00"))).toEqual([
      {
        date: "2026-12-11",
        in_days: 2,
        first: { id: ID(1), title: "Salida de Mateo", start: "13:00", from: "12:40", until: "13:50" },
        second: { id: ID(2), title: "Junta", start: "13:30", from: "13:30", until: "14:30" },
      },
    ]);
  });

  it("leaves blocks that only touch", () => {
    // The pickup's block ends at 13:50; a meeting at 13:50 starts right then.
    expect(findClashes(calendar([meeting(2, "2026-12-11", "13:50")]), at("08:00"))).toEqual([]);
    // A meeting at 11:40 ends at 12:40, when it's time to leave.
    expect(findClashes(calendar([meeting(2, "2026-12-11", "11:40")]), at("08:00"))).toEqual([]);
  });

  it("finds two one-off events at once and ignores events without a time", () => {
    const clashes = findClashes(calendar([meeting(2, "2026-12-10", "10:00"), meeting(3, "2026-12-10", "10:30"), meeting(4, "2026-12-10", null)], []), at("08:00"));
    expect(clashes.map(clashKey)).toEqual([`${ID(2)}|${ID(3)}`]);
  });

  it("leaves two weekly events alone: the routine the person already confirmed", () => {
    const sofi = { ...pickup, id: ID(5), title: "Salida de Sofi" };
    expect(findClashes(calendar([], [pickup, sofi]), at("08:00"))).toEqual([]);
  });

  it("ignores a proposed weekly event until the person confirms it", () => {
    const proposed = { ...pickup, status: "proposed" as const };
    expect(findClashes(calendar([meeting(2, "2026-12-11", "13:30")], [proposed]), at("08:00"))).toEqual([]);
  });

  it("looks a week ahead and leaves out what already started today", () => {
    expect(findClashes(calendar([meeting(2, "2026-12-16", "13:30")]), at("08:00"))).toEqual([]);
    expect(findClashes(calendar([meeting(2, "2026-12-11", "13:30")]), at("12:45", "2026-12-11"))).toEqual([]);
    expect(findClashes(calendar([meeting(2, "2026-12-11", "13:30")]), at("12:30", "2026-12-11"))).toHaveLength(1);
  });

  it("is empty without a calendar", () => {
    expect(findClashes(undefined, at("08:00"))).toEqual([]);
  });
});
