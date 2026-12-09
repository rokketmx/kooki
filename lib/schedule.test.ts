import { describe, expect, it } from "vitest";
import type { DocData } from "./memory/schema";
import { freeMinutes, MAX_FREE_MINUTES, nextEvent, todayEvents } from "./schedule";
import type { LocalNow } from "./time";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
// Wednesday 9 Dec 2026.
const at = (clock: string): LocalNow => {
  const [h, m] = clock.split(":").map(Number);
  return { date: "2026-12-09", minutes: h * 60 + m, weekday: 3 };
};

const calendar: DocData["calendar_context"] = {
  events: [
    { id: ID(1), date: "2026-12-09", start: "20:00", title: "Cena", kind: "social", source: "text" },
    { id: ID(2), date: "2026-12-10", start: "09:00", title: "Junta", kind: "meeting", source: "text" },
    { id: ID(3), date: "2026-12-09", start: null, title: "Sin hora", kind: "other", source: "text" },
  ],
  recurring: [
    { id: ID(4), title: "Salida escuela", days: [1, 2, 3, 4], start: "14:00", kind: "school", leave_minutes: 20, bring: [] },
    { id: ID(5), title: "Natación", days: [2, 4], start: "17:00", kind: "activity", leave_minutes: 15, bring: [] },
    { id: ID(6), title: "Inglés", days: [3], start: "16:00", kind: "activity", leave_minutes: 0, bring: [], status: "proposed" },
  ],
};

describe("schedule", () => {
  it("expands today's recurring events by weekday, skipping proposed ones and other days", () => {
    expect(todayEvents(calendar, at("08:00")).map((event) => event.title)).toEqual(["Salida escuela", "Cena"]);
    expect(todayEvents(undefined, at("08:00"))).toEqual([]);
  });

  it("counts free time until it's time to leave for the next event", () => {
    const events = todayEvents(calendar, at("13:15"));
    expect(nextEvent(events, at("13:15"))?.title).toBe("Salida escuela");
    expect(freeMinutes(events, at("13:15"))).toBe(25);
    // Already time to leave for school: the next one is dinner.
    expect(freeMinutes(events, at("19:50"))).toBe(10);
    expect(nextEvent(events, at("13:45"))?.title).toBe("Cena");
  });

  it("caps free time when nothing else is coming today", () => {
    expect(freeMinutes([], at("09:00"))).toBe(MAX_FREE_MINUTES);
    expect(freeMinutes([], at("23:30"))).toBe(30);
  });
});
