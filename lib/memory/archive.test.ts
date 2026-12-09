import { describe, expect, it } from "vitest";
import { findItem, restoreItem } from "./archive";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const coffee = { id: ID(1), name: "Café" };
const swim = { id: ID(2), title: "Natación", days: [2] };
const lunch = { id: ID(3), time: "14:00", label: "Sopa", source: "text" };

describe("findItem", () => {
  it("finds the item and the list it sits in", () => {
    expect(findItem("groceries", { items: [coffee] }, ID(1))).toEqual({ place: "items", item: coffee });
    expect(findItem("calendar_context", { events: [], recurring: [swim] }, ID(2))).toEqual({ place: "recurring", item: swim });
    expect(findItem("nutrition_log", { days: { "2026-12-08": { meals: [lunch] } } }, ID(3))).toEqual({ place: "2026-12-08", item: lunch });
  });

  it("gives null for an id the document doesn't have", () => {
    expect(findItem("groceries", { items: [coffee] }, ID(9))).toBeNull();
  });
});

describe("restoreItem", () => {
  it("puts the item back in its list", () => {
    expect(restoreItem("groceries", { items: [] }, "items", coffee)).toEqual({ items: [coffee] });
    expect(restoreItem("calendar_context", { events: [], recurring: [] }, "recurring", swim)).toEqual({ events: [], recurring: [swim] });
  });

  it("puts a meal back on its day, even if the day is gone", () => {
    expect(restoreItem("nutrition_log", { days: {} }, "2026-12-08", lunch)).toEqual({ days: { "2026-12-08": { meals: [lunch] } } });
  });

  it("changes nothing when the item is there already, so restoring twice is safe", () => {
    expect(restoreItem("groceries", { items: [coffee] }, "items", coffee)).toBe("present");
  });

  it("refuses a place that isn't a list of the document", () => {
    expect(restoreItem("groceries", { items: [] }, "chores", coffee)).toBeNull();
    expect(restoreItem("nutrition_log", { days: {} }, "items", lunch)).toBeNull();
  });
});
