import { describe, expect, it } from "vitest";
import { activeValue, answerLearned, followupHoursFor, learn, proposalOf, storedLearned, type Learned, type LearnEvent } from "./learning";
import { DOC_SCHEMAS, type DocData, type LoadedDocs } from "./memory/schema";

// Sunday 13 Dec 2026, 20:00 in Mexico City.
const AT = new Date("2026-12-14T02:00:00Z");
const TZ = "America/Mexico_City";
const PROFILE: DocData["profile_rules"] = {
  display_name: null, focus: [], day_start_hour: 7, overwhelm: null, nutrition_mode: "meals", kcal_goal: null,
  meal_gap_hours: 5, followup_hours: 36, locale: "es", tz: TZ, push_enabled: false, push_hour: 8, low_energy: false,
};
const DOCS: LoadedDocs = { profile_rules: PROFILE };
const ID = "3a1f6c2e-8b4d-4e7a-9c15-2f6d8e0b4a71";

// An event `daysAgo` days before AT, at a Mexico City clock time.
function at(daysAgo: number, clock = "12:00"): string {
  const [h, m] = clock.split(":").map(Number);
  const day = new Date(AT.getTime() - daysAgo * 86_400_000);
  const local = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() - (day.getUTCHours() < 6 ? 1 : 0), h + 6, m));
  return local.toISOString();
}
const ev = (type: LearnEvent["type"], daysAgo: number, hint: string | null = null, clock?: string): LearnEvent => ({
  type,
  hint_type: hint,
  at: at(daysAgo, clock),
});
const run = (events: LearnEvent[], learned?: Learned, docs: LoadedDocs = DOCS, when = AT) => learn({ events, docs, learned, at: when });
const item = (learned: Learned, key: string) => learned.items.find((i) => i.key === key);

// 6 breakdowns over 11 days, `firstOnly` of them stopped at the first step.
function breakdowns(firstOnly: number): LearnEvent[] {
  const days = [12, 10, 8, 6, 4, 1];
  return [...days.map((d) => ev("breakdown_requested", d)), ...days.slice(0, firstOnly).map((d) => ev("breakdown_first_step_only", d))];
}

describe("learn", () => {
  it("proposes nothing without the minimum evidence: 5 events over at least 7 days", () => {
    expect(run([]).items).toEqual([]);
    // 5 events, but all within 3 days.
    const tight = [3, 3, 2, 2, 1].map((d) => ev("breakdown_requested", d)).concat([3, 2, 1].map((d) => ev("breakdown_first_step_only", d)));
    expect(item(run(tight), "step_minutes")).toBeUndefined();
    // 4 events over 10 days.
    const few = [10, 7, 4, 1].map((d) => ev("breakdown_requested", d)).concat([10, 7, 4].map((d) => ev("breakdown_first_step_only", d)));
    expect(item(run(few), "step_minutes")).toBeUndefined();
  });

  it("stamps the person's local date, so it runs once a day", () => {
    expect(run([]).computed_on).toBe("2026-12-13");
  });

  it("proposes 3-minute steps when at least half the breakdowns stopped at the first step", () => {
    expect(item(run(breakdowns(2)), "step_minutes")).toBeUndefined();
    const learned = run(breakdowns(3));
    expect(item(learned, "step_minutes")).toMatchObject({
      status: "proposed",
      value: 3,
      evidence: { requested: 6, first_step_only: 3, days: 6 },
    });
    expect(proposalOf(learned)?.key).toBe("step_minutes");
    // Proposed is not in use.
    expect(activeValue(learned, "step_minutes")).toBeNull();
  });

  describe("hint_weights", () => {
    it("needs 5 shown hints over 7 days, and then applies at once", () => {
      expect(item(run([ev("hint_shown", 9, "restock")]), "hint_weights")).toBeUndefined();
      const twenty = [...Array(20).keys()].flatMap((n) => [
        ev("hint_shown", 14 - Math.floor(n / 2), n % 2 ? "restock" : "followup_due"),
        ev(n % 4 === 0 ? "hint_accepted" : "hint_dismissed", 14 - Math.floor(n / 2), n % 2 ? "restock" : "followup_due"),
      ]);
      const learned = run(twenty);
      // followup_due: 5 taken up of 10 shown; restock: none of 10.
      expect(item(learned, "hint_weights")).toMatchObject({
        status: "active",
        value: { followup_due: 0.5, restock: 0 },
        evidence: { shown: 20, accepted: 5, dismissed: 15 },
      });
    });

    it("weighs (taken up + 1) / (shown + 2) and counts an answer only after a hint of that kind was shown", () => {
      const events = [
        // Reported by the browser with nothing shown before: ignored.
        ev("hint_accepted", 12, "chore_due"),
        ev("hint_accepted", 12, "restock"),
        ev("hint_shown", 11, "restock"),
        ev("hint_accepted", 11, "restock"),
        ev("hint_accepted", 11, "restock"),
        ev("hint_shown", 8, "restock"),
        ev("hint_shown", 6, "restock"),
        ev("hint_dismissed", 6, "restock"),
        ev("hint_shown", 3, "idea_review"),
        ev("hint_shown", 1, "idea_review"),
        ev("hint_accepted", 1, "idea_review"),
      ];
      const value = activeValue(run(events), "hint_weights");
      expect(value).toEqual({ restock: 0.4, idea_review: 0.5 });
      expect(value).not.toHaveProperty("chore_due");
    });

    it("puts a kind last (0) after three 'Not now' in a row", () => {
      const events = [10, 8, 6, 4, 2].flatMap((d, n) => [
        ev("hint_shown", d, "restock"),
        ev(n < 2 ? "hint_accepted" : "hint_dismissed", d, "restock"),
      ]);
      expect(activeValue(run(events), "hint_weights")).toEqual({ restock: 0 });
      // One taken up at the end breaks the streak.
      const back = [...events, ev("hint_shown", 1, "restock"), ev("hint_accepted", 1, "restock")];
      expect(activeValue(run(back), "hint_weights")?.restock).toBeGreaterThan(0);
    });
  });

  it("learns the usual time of each meal from when meals are logged, rounded to 15 minutes", () => {
    const lunches = [12, 10, 8, 6, 3].map((d, n) => ev("meal_logged", d, null, ["14:05", "14:20", "13:50", "14:10", "14:40"][n]));
    const breakfasts = [9, 2].map((d) => ev("meal_logged", d, null, "08:00"));
    expect(item(run([...lunches, ...breakfasts]), "meal_times")).toMatchObject({
      status: "proposed",
      value: { lunch: "14:15" },
      evidence: { meals: 5, days: 5 },
    });
  });

  it("works out the daily card's hour only for someone with the daily push on", () => {
    const opens = [13, 11, 9, 7, 5, 3].map((d) => ev("app_open", d, null, "21:10"));
    expect(item(run(opens), "push_hour")).toBeUndefined();
    const withPush: LoadedDocs = { profile_rules: { ...PROFILE, push_enabled: true } };
    expect(item(run(opens, undefined, withPush), "push_hour")).toMatchObject({ status: "proposed", value: 21, evidence: { median_hour: 21 } });
    // Already at that hour: nothing to propose.
    const same: LoadedDocs = { profile_rules: { ...PROFILE, push_enabled: true, push_hour: 21 } };
    expect(item(run(opens, undefined, same), "push_hour")).toBeUndefined();
  });

  it("learns how long each contact takes to answer from the follow-ups marked done", () => {
    const done = (contact: string, daysAgo: number, hours: number) => {
      const doneAt = at(daysAgo);
      return {
        id: crypto.randomUUID(),
        topic: "Cotización",
        contact,
        status: "done" as const,
        created_at: new Date(Date.parse(doneAt) - hours * 3_600_000).toISOString(),
        next_check_at: doneAt,
        done_at: doneAt,
      };
    };
    const items = [done("Carlos", 12, 20), done("carlos ", 9, 30), done("Carlos", 5, 24), done("Clínica Sol", 3, 80), done("Clínica Sol", 1, 70)];
    const learned = run([], undefined, { ...DOCS, followups: { items } });
    expect(item(learned, "followup_hours")).toMatchObject({ status: "active", value: { Carlos: 24 }, evidence: { followups: 5, contacts: 1 } });
    const hours = followupHoursFor(learned);
    expect(hours("CARLOS")).toBe(24);
    expect(hours("Clínica Sol")).toBeUndefined();
    expect(hours(null)).toBeUndefined();
  });

  it("doesn't work out a forgotten learning again for 14 days", () => {
    const proposed = run(breakdowns(4));
    const forgotten = answerLearned(proposed, item(proposed, "step_minutes")!.id, "forget", AT)!;
    expect(item(forgotten, "step_minutes")).toMatchObject({ status: "forgotten", value: null, evidence: {} });
    const later = new Date(AT.getTime() + 13 * 86_400_000);
    const recent = [12, 10, 8, 6, 4, 1].map((d) => ev("breakdown_requested", d - 13)).concat([12, 10, 8].map((d) => ev("breakdown_first_step_only", d - 13)));
    expect(item(run(recent, forgotten, DOCS, later), "step_minutes")?.status).toBe("forgotten");
    const after = new Date(AT.getTime() + 15 * 86_400_000);
    expect(item(run(recent.map((e) => ({ ...e, at: new Date(Date.parse(e.at) + 2 * 86_400_000).toISOString() })), forgotten, DOCS, after), "step_minutes")?.status).toBe("proposed");
  });

  it("after a reset learns only from what comes next", () => {
    const proposed = run(breakdowns(4));
    const reset = answerLearned(proposed, item(proposed, "step_minutes")!.id, "reset", AT)!;
    expect(item(reset, "step_minutes")).toMatchObject({ status: "forgotten", since: AT.toISOString() });
    // The same old events: nothing comes back.
    const tomorrow = new Date(AT.getTime() + 86_400_000);
    expect(item(run(breakdowns(4), reset, DOCS, tomorrow), "step_minutes")?.status).toBe("forgotten");
  });

  it("keeps an accepted proposal as it is, and drops a proposal whose evidence is gone", () => {
    const proposed = run(breakdowns(4));
    const id = item(proposed, "step_minutes")!.id;
    const accepted = answerLearned(proposed, id, "accept", AT)!;
    expect(activeValue(accepted, "step_minutes")).toBe(3);
    expect(item(run([], accepted), "step_minutes")).toMatchObject({ id, status: "active", value: 3 });
    expect(item(run([], proposed), "step_minutes")).toBeUndefined();
  });

  it("keeps the id and date of a proposal that didn't change", () => {
    const first = run(breakdowns(4));
    const again = run(breakdowns(4), first, DOCS, new Date(AT.getTime() + 3_600_000));
    expect(item(again, "step_minutes")).toEqual(item(first, "step_minutes"));
  });

  it("always fits its schema", () => {
    expect(DOC_SCHEMAS.learned.safeParse(run(breakdowns(4))).success).toBe(true);
  });
});

describe("answerLearned", () => {
  const base: Learned = { items: [{ id: ID, key: "step_minutes", value: 3, status: "active", evidence: { requested: 6 } }] };

  it("accepts only a proposal and answers null for an unknown id", () => {
    expect(answerLearned(base, ID, "accept", AT)).toBeNull();
    expect(answerLearned(base, crypto.randomUUID(), "forget", AT)).toBeNull();
  });
});

describe("storedLearned", () => {
  it("starts over from anything that doesn't fit", () => {
    expect(storedLearned(null)).toEqual({ items: [] });
    expect(storedLearned({ items: [{ key: "mood", value: "sad" }] })).toEqual({ items: [] });
    expect(storedLearned({ items: [{ id: ID, key: "step_minutes", value: 30, status: "active", evidence: {} }] })).toEqual({ items: [] });
  });
});
