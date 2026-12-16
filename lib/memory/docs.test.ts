import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { applyChanges, changeItem, confirmWeekly, EDIT_MAX, EDITABLE, listItems, type ItemDoc } from "./docs";
import { DOC_SCHEMAS } from "./schema";
import { resolveSeed } from "@/lib/demo/seed";

const A = "6f1c1b7e-0000-4000-8000-000000000001";
const B = "6f1c1b7e-0000-4000-8000-000000000002";

describe("listItems", () => {
  it("collects every list of a document", () => {
    const calendar = { events: [{ id: A, title: "Festival" }], recurring: [{ id: B, title: "Natación" }] };
    expect(listItems("calendar_context", calendar).map((item) => item.id)).toEqual([A, B]);
  });

  it("collects meals across days", () => {
    const log = { days: { "2026-12-08": { meals: [{ id: A }] }, "2026-12-09": { meals: [{ id: B }] } } };
    expect(listItems("nutrition_log", log).map((item) => item.id)).toEqual([A, B]);
  });

  it("skips anything that isn't an item and survives missing lists", () => {
    expect(listItems("parking_lot", { ideas: [null, "x", { text: "no id" }, { id: A }] })).toEqual([{ id: A }]);
    expect(listItems("groceries", {})).toEqual([]);
  });
});

describe("changeItem", () => {
  const ideas = { ideas: [{ id: A, text: "uno" }, { id: B, text: "dos" }] };

  it("changes one item and leaves the input alone", () => {
    const next = changeItem("parking_lot", ideas, B, (item) => ({ ...item, text: "otra" }));
    expect(next).toEqual({ ideas: [{ id: A, text: "uno" }, { id: B, text: "otra" }] });
    expect(ideas.ideas[1].text).toBe("dos");
  });

  it("removes an item when the change gives null", () => {
    expect(changeItem("parking_lot", ideas, A, () => null)).toEqual({ ideas: [{ id: B, text: "dos" }] });
  });

  it("finds a meal inside its day", () => {
    const log = { days: { "2026-12-09": { meals: [{ id: A, label: "x" }] } } };
    expect(changeItem("nutrition_log", log, A, () => null)).toEqual({ days: { "2026-12-09": { meals: [] } } });
  });

  it("is null when no item has that id", () => {
    expect(changeItem("parking_lot", ideas, "nope", () => null)).toBeNull();
  });
});

describe("applyChanges", () => {
  const event = { id: A, title: "Natación", start: "17:00", kind: "activity" };

  it("changes only editable fields the item already has", () => {
    expect(applyChanges("calendar_context", event, { title: "Nado", date: "2026-12-12", kind: "school" })).toEqual({
      ...event,
      title: "Nado",
    });
  });

  it("drops a meal's calorie estimate with the text it was about", () => {
    const meal = { id: A, label: "Torta", time: "14:00", kcal_est: 640 };
    expect(applyChanges("nutrition_log", meal, { time: "15:00" })).toEqual({ ...meal, time: "15:00" });
    expect(applyChanges("nutrition_log", meal, { label: "Ensalada" })).toEqual({ id: A, label: "Ensalada", time: "14:00" });
  });
});

describe("confirmWeekly", () => {
  const calendar = {
    events: [{ id: A, title: "Festival" }],
    recurring: [{ id: B, title: "Natación", status: "proposed" }],
  };

  it("makes a proposed weekly event count, leaving the rest as it was", () => {
    expect(confirmWeekly(calendar, B)).toEqual({ ...calendar, recurring: [{ id: B, title: "Natación", status: "active" }] });
    expect(calendar.recurring[0].status).toBe("proposed");
  });

  it("is null for a one-off event or an unknown id", () => {
    expect(confirmWeekly(calendar, A)).toBeNull();
    expect(confirmWeekly(calendar, "6f1c1b7e-0000-4000-8000-0000000000ff")).toBeNull();
  });
});

describe("EDIT_MAX", () => {
  // "Mi memoria" stops typing at these limits: each must be exactly what the document's schema accepts,
  // or a correction fails on save. Checked on the demo's documents, which have every editable text field.
  const seed = JSON.parse(readFileSync("public/demo/seed.es.json", "utf8"));
  const docs = resolveSeed(seed, new Date("2026-12-14T16:20:00Z")) as Record<ItemDoc, Record<string, unknown>>;
  const cases = (Object.keys(EDITABLE) as ItemDoc[]).flatMap((doc) =>
    EDITABLE[doc]
      .filter((field) => !["date", "time", "start"].includes(field))
      .map((field) => {
        const item = listItems(doc, docs[doc]).find((candidate) => typeof candidate[field] === "string");
        return [doc, field, item] as const;
      }),
  );

  it.each(cases)("%s.%s holds its limit and not one more", (doc, field, item) => {
    expect(item).toBeDefined();
    const max = EDIT_MAX[field];
    const withLength = (length: number) =>
      DOC_SCHEMAS[doc].safeParse(changeItem(doc, docs[doc], item!.id, (current) => applyChanges(doc, current, { [field]: "a".repeat(length) }))).success;
    expect(DOC_SCHEMAS[doc].safeParse(docs[doc]).success).toBe(true);
    expect(withLength(max)).toBe(true);
    expect(withLength(max + 1)).toBe(false);
  });
});
