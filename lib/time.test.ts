import { describe, expect, it } from "vitest";
import { addDays, clockToMinutes, daysBetween, localNow, minutesToClock, nextWeekday, resolveDay, weekdayOf } from "./time";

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

describe("resolveDay", () => {
  // Wednesday.
  const today = "2026-12-09";

  it.each([
    ["today", "2026-12-09"],
    ["tomorrow", "2026-12-10"],
    ["in_2_days", "2026-12-11"],
    ["friday", "2026-12-11"],
    ["wednesday", "2026-12-09"],
    ["monday", "2026-12-14"],
    ["friday_next_week", "2026-12-18"],
    ["monday_next_week", "2026-12-14"],
    ["december_23", "2026-12-23"],
    // Written as the model does now and then.
    ["Tuesday_next_week", "2026-12-15"],
    ["tuesday next week", "2026-12-15"],
  ])("%s is %s", (said, date) => {
    expect(resolveDay(today, said)).toBe(date);
  });

  it("finds the next day with that number, in the month that has it", () => {
    expect(resolveDay(today, "day_9")).toBe("2026-12-09");
    expect(resolveDay(today, "day_30")).toBe("2026-12-30");
    expect(resolveDay(today, "day_5")).toBe("2027-01-05");
    expect(resolveDay("2027-02-01", "day_30")).toBe("2027-03-30");
    expect(resolveDay(today, "day_0")).toBeNull();
    expect(resolveDay(today, "day_32")).toBeNull();
  });

  it("picks the year itself: the coming one, or the one that just passed", () => {
    expect(resolveDay(today, "january_12")).toBe("2027-01-12");
    expect(resolveDay(today, "2026-01-12")).toBe("2027-01-12");
    expect(resolveDay(today, "december_1")).toBe("2026-12-01");
    expect(resolveDay("2027-01-05", "december_23")).toBe("2026-12-23");
    // The next February 29.
    expect(resolveDay("2027-03-10", "february_29")).toBe("2028-02-29");
  });

  it("refuses anything else", () => {
    for (const said of ["", "soon", "next_week", "friday_13", "february_30", "in_x_days", "2026-13-40", "constructor"]) {
      expect(resolveDay(today, said)).toBeNull();
    }
  });
});
