import { describe, expect, it } from "vitest";
import { clashKey } from "./clashes";
import type { LoadedDocs } from "./memory/schema";
import type { LocalNow } from "./time";
import { agendaFor } from "./turn-result";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
// Wednesday 9 Dec 2026, 12:00.
const NOW: LocalNow = { date: "2026-12-09", minutes: 12 * 60, weekday: 3 };

type Calendar = NonNullable<LoadedDocs["calendar_context"]>;
const pickup: Calendar["recurring"][number] = {
  id: ID(1),
  title: "Salida",
  days: [1, 2, 3, 4, 5],
  start: "14:00",
  kind: "school",
  member_id: ID(9),
  leave_minutes: 20,
  bring: [],
  status: "active",
};
const before: LoadedDocs = {
  family: { members: [{ id: ID(9), nickname: "Mateo" }] },
  calendar_context: { events: [], recurring: [pickup] },
};
const meeting = (id: number, date: string, start: string) => ({ id: ID(id), date, start, title: "Junta", kind: "meeting" as const, source: "text" as const });

describe("agendaFor", () => {
  it("lists the weekly events this turn proposed, with the child's nickname", () => {
    const swimming = { ...pickup, id: ID(2), title: "Natación", days: [2, 4], start: "17:00", status: "proposed" as const };
    const written = { calendar_context: { events: [], recurring: [pickup, swimming] } };
    expect(agendaFor(before, written, NOW).weekly).toEqual([{ id: ID(2), title: "Natación", days: [2, 4], start: "17:00", member: "Mateo" }]);
  });

  it("asks again for a confirmed one the turn moved, and not for one still waiting from before", () => {
    const moved = { calendar_context: { events: [], recurring: [{ ...pickup, start: "13:00", status: "proposed" as const }] } };
    expect(agendaFor(before, moved, NOW).weekly.map((w) => w.start)).toEqual(["13:00"]);
    const waiting: LoadedDocs = { ...before, calendar_context: { events: [], recurring: [{ ...pickup, status: "proposed" }] } };
    expect(agendaFor(waiting, {}, NOW).weekly).toEqual([]);
  });

  it("brings only the clashes this turn created", () => {
    const old = meeting(3, "2026-12-10", "13:30");
    const withOld: LoadedDocs = { ...before, calendar_context: { events: [old], recurring: [pickup] } };
    const written = { calendar_context: { events: [old, meeting(4, "2026-12-11", "14:00")], recurring: [pickup] } };
    expect(agendaFor(withOld, written, NOW).clashes.map((clash) => [clash.date, clashKey(clash)])).toEqual([["2026-12-11", `${ID(1)}|${ID(4)}`]]);
  });

  it("says when to leave for the next trip today, from the documents after the turn", () => {
    expect(agendaFor(before, {}, NOW).leave).toEqual({ title: "Salida", start: "14:00", leave_at: "13:40" });
    // A meeting before it with no travel doesn't hide it.
    const withMeeting = { calendar_context: { events: [meeting(3, "2026-12-09", "12:30")], recurring: [pickup] } };
    expect(agendaFor(before, withMeeting, NOW).leave?.title).toBe("Salida");
    // Past the time to leave there's nothing to say; nor for something with no travel time.
    expect(agendaFor(before, {}, { ...NOW, minutes: 13 * 60 + 45 }).leave).toBeNull();
    const noTravel = { calendar_context: { events: [], recurring: [{ ...pickup, leave_minutes: 0 }] } };
    expect(agendaFor(before, noTravel, NOW).leave).toBeNull();
  });

  it("is empty without a calendar", () => {
    expect(agendaFor({}, {}, NOW)).toEqual({ weekly: [], clashes: [], leave: null });
  });
});
