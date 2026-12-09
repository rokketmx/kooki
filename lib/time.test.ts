import { describe, expect, it } from "vitest";
import { addDays, clockToMinutes, daysBetween, localNow, minutesToClock, nextWeekday, weekdayOf } from "./time";

describe("time", () => {
  it("reads today's date, clock and weekday in the person's zone", () => {
    // 02:30 UTC on Thursday is still Wednesday evening in Mexico City (UTC−6).
    expect(localNow(new Date("2026-12-10T02:30:00Z"), "America/Mexico_City")).toEqual({
      date: "2026-12-09",
      minutes: 20 * 60 + 30,
      weekday: 3,
    });
    expect(localNow(new Date("2026-12-10T00:00:00Z"), "Asia/Tokyo").minutes).toBe(9 * 60);
  });

  it("counts days across months, years and daylight saving changes", () => {
    expect(weekdayOf("2026-12-13")).toBe(7);
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
    expect(daysBetween("2026-12-09", "2026-11-23")).toBe(-16);
  });

  it("finds the next weekday, today included", () => {
    expect(nextWeekday("2026-12-09", 3)).toBe("2026-12-09");
    expect(nextWeekday("2026-12-09", 6)).toBe("2026-12-12");
    expect(nextWeekday("2026-12-13", 6)).toBe("2026-12-19");
  });

  it("converts clock times both ways and wraps past midnight", () => {
    expect(clockToMinutes("14:05")).toBe(845);
    expect(minutesToClock(845)).toBe("14:05");
    expect(minutesToClock(1440 + 15)).toBe("00:15");
    expect(minutesToClock(-30)).toBe("23:30");
  });
});
