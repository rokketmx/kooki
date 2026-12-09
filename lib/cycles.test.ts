import { describe, expect, it } from "vitest";
import { choreStatus, cycleOf, groceryStatus, isDue } from "./cycles";

const TODAY = "2026-12-09";

describe("cycleOf", () => {
  it("has no cycle with one purchase, but knows how long ago it was", () => {
    expect(cycleOf(["2026-12-01"], TODAY)).toEqual({ avg_cycle_days: null, days_since: 8 });
    expect(cycleOf([], TODAY)).toEqual({ avg_cycle_days: null, days_since: null });
  });

  it("averages the gaps between purchases, in any order and without repeats", () => {
    expect(cycleOf(["2026-11-22", "2026-11-08"], TODAY)).toEqual({ avg_cycle_days: 14, days_since: 17 });
    expect(cycleOf(["2026-11-01", "2026-11-08", "2026-11-08", "2026-11-15", "2026-11-23", "2026-11-29"], TODAY)).toEqual({
      avg_cycle_days: 7,
      days_since: 10,
    });
  });

  it("never reports a cycle shorter than a day", () => {
    expect(cycleOf(["2026-12-09", "2026-12-09"], TODAY).avg_cycle_days).toBeNull();
  });
});

describe("status", () => {
  it("is due once the usual cycle has passed or will by tomorrow", () => {
    expect(isDue({ avg_cycle_days: 14, days_since: 12 })).toBe(false);
    expect(isDue({ avg_cycle_days: 14, days_since: 13 })).toBe(true);
    expect(isDue({ avg_cycle_days: null, days_since: 40 })).toBe(false);
  });

  it("keeps a grocery item on the list until it's bought", () => {
    expect(groceryStatus({ avg_cycle_days: 14, days_since: 2 }, "on_list")).toBe("on_list");
    expect(groceryStatus({ avg_cycle_days: 14, days_since: 15 }, "ok")).toBe("due_soon");
    expect(choreStatus({ avg_cycle_days: 3, days_since: 1 })).toBe("ok");
  });
});
