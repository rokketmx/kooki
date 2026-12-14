import { describe, expect, it } from "vitest";
import type { DocData, LoadedDocs } from "./memory/schema";
import { turnContext } from "./proactive";

const ID = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
// Wednesday 9 Dec 2026 in Mexico City (UTC−6).
const at = (clock: string) => new Date(`2026-12-09T${clock}:00-06:00`);

const profile: DocData["profile_rules"] = {
  display_name: null,
  focus: [],
  day_start_hour: 8,
  overwhelm: null,
  nutrition_mode: "meals",
  kcal_goal: null,
  meal_gap_hours: 5,
  followup_hours: 36,
  locale: "es",
  tz: "America/Mexico_City",
  push_enabled: false,
  push_hour: 8,
  low_energy: false,
};

const meals = (clocks: string[], date = "2026-12-09"): DocData["nutrition_log"] => ({
  days: { [date]: { meals: clocks.map((time, i) => ({ id: ID(50 + i), time, label: "Comida", source: "text" as const })) } },
});

const dinner: DocData["calendar_context"] = {
  events: [{ id: ID(40), date: "2026-12-09", start: "19:00", title: "Cena del partido", kind: "social", source: "text" }],
  recurring: [],
};

const types = (docs: LoadedDocs, clock: string) => turnContext(docs, at(clock)).hints.map((hint) => hint.type);

describe("restock and chores", () => {
  const groceries: DocData["groceries"] = {
    items: [
      { id: ID(1), name: "Café", purchases: ["2026-11-08", "2026-11-22"], avg_cycle_days: 14, status: "ok" },
      { id: ID(2), name: "Leche", purchases: ["2026-12-01", "2026-12-06"], avg_cycle_days: 5, status: "ok" },
      { id: ID(3), name: "Pan", purchases: ["2026-11-01", "2026-11-03"], avg_cycle_days: 2, status: "on_list" },
      { id: ID(4), name: "Arroz", purchases: ["2026-11-01"], avg_cycle_days: null, status: "ok" },
    ],
  };

  it("suggests items whose usual cycle has passed, with the numbers behind it", () => {
    const { hints } = turnContext({ profile_rules: profile, groceries }, at("10:00"));
    expect(hints).toEqual([
      {
        id: "h1",
        type: "restock",
        evidence: [{ doc: "groceries", id: ID(1), fields: { name: "Café", last_purchase_days_ago: 17, avg_cycle_days: 14 } }],
      },
    ]);
  });

  it("flags a chore that's due by its own history", () => {
    const household: DocData["household"] = {
      chores: [{ id: ID(5), name: "Ropa de color", history: ["2026-12-01", "2026-12-04"], avg_cycle_days: 3, status: "ok" }],
    };
    expect(turnContext({ profile_rules: profile, household }, at("10:00")).hints[0].evidence[0].fields).toEqual({
      name: "Ropa de color",
      days_since_last: 5,
      avg_cycle_days: 3,
    });
  });
});

describe("followup_due", () => {
  const followups = (next: string): DocData["followups"] => ({
    items: [
      {
        id: ID(6),
        topic: "Cotización",
        contact: null,
        status: "waiting_reply",
        created_at: "2026-12-07T10:00:00-06:00",
        next_check_at: next,
      },
    ],
  });

  it("brings up a follow-up only once its check time has passed", () => {
    expect(types({ profile_rules: profile, followups: followups("2026-12-09T09:00:00-06:00") }, "10:00")).toEqual(["followup_due"]);
    expect(types({ profile_rules: profile, followups: followups("2026-12-09T12:00:00-06:00") }, "10:00")).toEqual([]);
  });

  it("ignores finished ones", () => {
    const done = followups("2026-12-08T09:00:00-06:00");
    done.items[0].status = "done";
    expect(types({ profile_rules: profile, followups: done }, "10:00")).toEqual([]);
  });
});

describe("meal_gap", () => {
  it("asks once the usual gap has passed", () => {
    const { hints } = turnContext({ profile_rules: profile, nutrition_log: meals(["08:30"]) }, at("14:00"));
    expect(hints[0]).toEqual({
      id: "h1",
      type: "meal_gap",
      evidence: [{ doc: "nutrition_log", fields: { hours_since_last_meal: 5, meal_gap_hours: 5 } }],
    });
  });

  it("stays quiet before the gap when nothing is coming up", () => {
    expect(types({ profile_rules: profile, nutrition_log: meals(["11:00"]) }, "14:00")).toEqual([]);
  });

  it("suggests eating before an event that would stretch the gap, and cites it", () => {
    const { hints } = turnContext({ profile_rules: profile, nutrition_log: meals(["14:00"]), calendar_context: dinner }, at("17:30"));
    expect(hints[0].evidence).toEqual([
      { doc: "nutrition_log", fields: { hours_since_last_meal: 3, meal_gap_hours: 5 } },
      { doc: "calendar_context", id: ID(40), fields: { title: "Cena del partido", start: "19:00" } },
    ]);
  });

  it("counts from yesterday's last meal, but not with nothing logged or outside waking hours", () => {
    expect(types({ profile_rules: profile, nutrition_log: meals(["21:00"], "2026-12-08") }, "09:00")).toEqual(["meal_gap"]);
    expect(types({ profile_rules: profile, nutrition_log: { days: {} } }, "15:00")).toEqual([]);
    expect(types({ profile_rules: profile, nutrition_log: meals(["08:00"]) }, "22:30")).toEqual([]);
    expect(types({ profile_rules: profile, nutrition_log: meals(["21:00"], "2026-12-08") }, "07:00")).toEqual([]);
  });
});

describe("payment_due and school_prep", () => {
  const event = (n: number, date: string, extra: Partial<DocData["calendar_context"]["events"][number]>) => ({
    id: ID(n), date, start: null, title: `Evento ${n}`, kind: "school" as const, source: "flyer" as const, ...extra,
  });
  const calendar = (events: DocData["calendar_context"]["events"]): LoadedDocs => ({ profile_rules: profile, calendar_context: { events, recurring: [] } });
  const pay = (due: string, paid = false) => ({ payment: { amount: 150, due, paid } });

  it("brings up an unpaid fee the day before and on the day, with its numbers", () => {
    const docs = calendar([event(1, "2026-12-18", pay("2026-12-10")), event(2, "2026-12-18", pay("2026-12-09"))]);
    const { hints } = turnContext(docs, at("10:00"));
    expect(hints.map((h) => h.evidence[0].fields)).toEqual([
      { title: "Evento 2", amount: 150, due_in_days: 0 },
      { title: "Evento 1", amount: 150, due_in_days: 1 },
    ]);
    expect(hints.every((h) => h.type === "payment_due" && h.evidence[0].doc === "calendar_context")).toBe(true);
  });

  it("stays quiet about a fee that's paid, further off, or already past", () => {
    const docs = calendar([event(1, "2026-12-18", pay("2026-12-10", true)), event(2, "2026-12-18", pay("2026-12-11")), event(3, "2026-12-18", pay("2026-12-08"))]);
    expect(types(docs, "10:00")).toEqual([]);
  });

  it("says what to bring the day before a one-off event, and only then", () => {
    const docs = calendar([
      event(1, "2026-12-10", { bring: ["Disfraz de animal", "Gorra"] }),
      event(2, "2026-12-10", {}),
      event(3, "2026-12-11", { bring: ["Lunch"] }),
    ]);
    const { hints } = turnContext(docs, at("10:00"));
    expect(hints).toEqual([{ id: "h1", type: "school_prep", evidence: [{ doc: "calendar_context", id: ID(1), fields: { title: "Evento 1", bring: "Disfraz de animal, Gorra" } }] }]);
  });
});

describe("idea_review and limits", () => {
  it("reviews parked ideas on their day, most urgent types first and at most 2 per type", () => {
    const parking_lot: DocData["parking_lot"] = {
      ideas: [1, 2, 3].map((n) => ({ id: ID(10 + n), text: `Idea ${n}`, created_at: `2026-12-0${n}T10:00:00-06:00`, review_on: "2026-12-09" })),
    };
    parking_lot.ideas.push({ id: ID(20), text: "Luego", created_at: "2026-12-08T10:00:00-06:00", review_on: "2026-12-12" });
    const context = turnContext({ profile_rules: profile, parking_lot, nutrition_log: meals(["08:30"]) }, at("14:00"));
    expect(context.hints.map((hint) => [hint.id, hint.type, hint.evidence[0].id])).toEqual([
      ["h1", "meal_gap", undefined],
      ["h2", "idea_review", ID(11)],
      ["h3", "idea_review", ID(12)],
    ]);
    expect(context.hints[1].evidence[0].fields).toEqual({ days_parked: 8 });
  });

  it("reports free minutes until the next event", () => {
    expect(turnContext({ profile_rules: profile, calendar_context: dinner }, at("18:35")).free_minutes_until_next_event).toBe(25);
  });
});

describe("fog mode", () => {
  it("keeps only the meal-gap question", () => {
    const groceries: DocData["groceries"] = {
      items: [{ id: ID(1), name: "Café", purchases: ["2026-11-08", "2026-11-22"], avg_cycle_days: 14, status: "ok" }],
    };
    const docs = { groceries, nutrition_log: meals(["08:00"]) };
    expect(types({ ...docs, profile_rules: profile }, "14:00")).toEqual(["meal_gap", "restock"]);
    expect(types({ ...docs, profile_rules: { ...profile, low_energy: true } }, "14:00")).toEqual(["meal_gap"]);
    expect(types({ groceries, nutrition_log: meals(["13:00"]), profile_rules: { ...profile, low_energy: true } }, "14:00")).toEqual([]);
  });
});

describe("what was learned (lib/learning.ts)", () => {
  const learned = (items: DocData["learned"]["items"]): DocData["learned"] => ({ items });
  const LEARNED_ID = "3a1f6c2e-8b4d-4e7a-9c15-2f6d8e0b4a71";

  it("asks about the kinds the person takes up most first, but keeps the timed ones on top", () => {
    const docs: LoadedDocs = {
      profile_rules: profile,
      groceries: { items: [{ id: ID(1), name: "Café", purchases: ["2026-11-08", "2026-11-22"], avg_cycle_days: 14, status: "ok" }] },
      parking_lot: { ideas: [{ id: ID(20), text: "Huerto", created_at: "2026-12-01T10:00:00Z", review_on: "2026-12-05" }] },
      nutrition_log: meals(["08:00"]),
    };
    expect(types(docs, "14:00")).toEqual(["meal_gap", "restock", "idea_review"]);
    const weights = (value: Record<string, number>, status: "active" | "proposed" = "active") =>
      learned([{ id: LEARNED_ID, key: "hint_weights", value, status, evidence: {} }]);
    expect(types({ ...docs, learned: weights({ idea_review: 0.8, restock: 0 }) }, "14:00")).toEqual(["meal_gap", "idea_review", "restock"]);
    // Not in use: the usual order.
    expect(types({ ...docs, learned: weights({ idea_review: 0.8, restock: 0 }, "proposed") }, "14:00")).toEqual(["meal_gap", "restock", "idea_review"]);
  });

  it("asks 'did you eat?' an hour after the usual meal time once the person said yes to it", () => {
    const usual = (status: "active" | "proposed") =>
      learned([{ id: LEARNED_ID, key: "meal_times", value: { lunch: "13:00" }, status, evidence: {} }]);
    const docs: LoadedDocs = { profile_rules: profile, nutrition_log: meals(["10:30"]) };
    // 3.5 h since the last meal: under the 5 h gap.
    expect(types({ ...docs, learned: usual("proposed") }, "14:00")).toEqual([]);
    expect(types({ ...docs, learned: usual("active") }, "13:30")).toEqual([]);
    const { hints } = turnContext({ ...docs, learned: usual("active") }, at("14:00"));
    expect(hints[0].type).toBe("meal_gap");
    expect(hints[0].evidence).toContainEqual({ doc: "learned", fields: { usual_meal: "13:00" } });
    // Lunch already logged: nothing.
    expect(types({ ...docs, nutrition_log: meals(["10:30", "12:45"]), learned: usual("active") }, "14:00")).toEqual([]);
  });
});
