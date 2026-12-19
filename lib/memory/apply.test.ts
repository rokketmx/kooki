import { describe, expect, it } from "vitest";
import { applyTurnOutput, type StateUpdate } from "@/lib/ai/apply-turn";
import { applyToDoc, planUpdates, type ApplyContext } from "./apply";
import type { DocData } from "./schema";

const ID = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const UUID = /^[0-9a-f-]{36}$/;

const profile: DocData["profile_rules"] = {
  display_name: "Lucía",
  focus: [],
  day_start_hour: 7,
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

// Wednesday 9 Dec 2026, 15:00 in Mexico City.
const ctx = (over: Partial<ApplyContext> = {}): ApplyContext => ({
  at: new Date("2026-12-09T21:00:00Z"),
  now: { date: "2026-12-09", minutes: 15 * 60, weekday: 3 },
  source: "text",
  profile,
  familyIds: new Set([ID(30)]),
  ...over,
});

type Applied = { content: Record<string, never>; applied: number };

function apply(doc: StateUpdate["doc"], current: unknown, updates: Omit<StateUpdate, "doc">[], c = ctx()): Applied {
  const { planned } = planUpdates(updates.map((u) => ({ doc, ...u })));
  if (planned.length === 0) return { content: current as Applied["content"], applied: 0 };
  const result = applyToDoc(planned[0].doc, current, planned[0].ops, c);
  if (result === "invalid") throw new Error("invalid");
  return result as Applied;
}

describe("planUpdates", () => {
  it("rejects documents off the whitelist, like learned, and unknown ops", () => {
    const { planned, dropped } = planUpdates([
      { doc: "learned", op: "add", data: { key: "push_hour" } },
      { doc: "consents", op: "update", id: ID(1) },
      { doc: "groceries", op: "delete", id: ID(1) },
      { doc: "groceries", op: "update" },
      { doc: "groceries", op: "add", id: ID(9), data: { name: "Café" } },
    ]);
    expect(dropped).toBe(4);
    expect(planned).toEqual([{ doc: "groceries", ops: [{ op: "add", id: undefined, data: { name: "Café" } }] }]);
  });

  it("allows at most 2 deletions per turn", () => {
    const { planned, dropped } = planUpdates([1, 2, 3, 4].map((n) => ({ doc: "groceries", op: "archive", id: ID(n) })));
    expect(planned[0].ops).toHaveLength(2);
    expect(dropped).toBe(2);
  });

  it("cuts a turn down to 8 updates", () => {
    const updates = Array.from({ length: 12 }, (_, i) => ({ doc: "parking_lot", op: "add", data: { text: `Idea ${i}` } }));
    const output = applyTurnOutput.parse({ intent: "idea", state_updates: updates, assistant_reply: { text: "Listo." } });
    expect(output.state_updates).toHaveLength(8);
  });
});

describe("profile_rules", () => {
  it("only lets low_energy change, never the name or other fields", () => {
    const { content, applied } = apply("profile_rules", profile, [
      { op: "update", data: { display_name: "Otro", push_enabled: true, kcal_goal: 1200, low_energy: true } },
      { op: "update", data: { display_name: "Otro" } },
    ]);
    expect(applied).toBe(1);
    expect(content).toEqual({ ...profile, low_energy: true });
  });
});

describe("groceries", () => {
  const groceries: DocData["groceries"] = {
    items: [{ id: ID(1), name: "Café", purchases: ["2026-11-08", "2026-11-22"], avg_cycle_days: 14, status: "due_soon" }],
  };

  it("adds a new item with a server id, ignoring the model's id and extra fields", () => {
    const { content } = apply("groceries", null, [{ op: "add", id: ID(9), data: { name: "Leche", on_list: true, price: 30 } }]);
    expect(content.items).toEqual([{ id: expect.stringMatching(UUID), name: "Leche", purchases: [], avg_cycle_days: null, status: "on_list" }]);
    expect((content.items as { id: string }[])[0].id).not.toBe(ID(9));
  });

  it("records a purchase and recomputes the cycle; adding a known name updates it", () => {
    const { content } = apply("groceries", groceries, [{ op: "add", data: { name: "café", bought_today: true } }]);
    expect(content.items).toEqual([
      { id: ID(1), name: "Café", purchases: ["2026-11-08", "2026-11-22", "2026-12-09"], avg_cycle_days: 16, status: "ok" },
    ]);
  });

  it("drops an update or archive on an id that isn't there", () => {
    const { applied } = apply("groceries", groceries, [
      { op: "update", id: ID(99), data: { on_list: true } },
      { op: "archive", id: ID(98) },
    ]);
    expect(applied).toBe(0);
    expect(apply("groceries", groceries, [{ op: "archive", id: ID(1) }]).content).toEqual({ items: [] });
  });
});

describe("household", () => {
  const household: DocData["household"] = { chores: [{ id: ID(1), name: "Ropa de color", history: [], avg_cycle_days: null, status: "ok" }] };
  const done = (words?: string, name?: string) =>
    apply("household", household, [{ op: "update", id: ID(1), words, data: { done_today: true, ...(name && { name }) } }]).content.chores as DocData["household"]["chores"];

  it("marks a chore as done when the words name it, or name none", () => {
    for (const words of ["lavé la ropa", "ya lo hice", "done", undefined]) {
      expect(done(words)).toEqual([{ ...household.chores[0], history: ["2026-12-09"] }]);
    }
  });

  it("leaves a chore nobody named alone: what they said becomes its own", () => {
    const own = [household.chores[0], expect.objectContaining({ name: "ya pagué la luz", history: ["2026-12-09"] })];
    expect(done("ya pagué la luz")).toEqual(own);
    // Also when the model repeats the wrong chore's name.
    expect(done("ya pagué la luz", "Ropa de color")).toEqual(own);
  });

  it("knows a chore by its verb, whatever its form", () => {
    const dishes: DocData["household"] = { chores: [{ ...household.chores[0], name: "Lavar trastes" }] };
    const { content } = apply("household", dishes, [{ op: "update", id: ID(1), words: "ya lavé los platos", data: { done_today: true } }]);
    expect(content.chores).toEqual([{ ...dishes.chores[0], history: ["2026-12-09"] }]);
  });
});

describe("family", () => {
  it("refuses a nickname that carries a full name or an age", () => {
    const { applied } = apply("family", null, [
      { op: "add", data: { nickname: "María García López" } },
      { op: "add", data: { nickname: "Ana 7" } },
      { op: "add", data: { nickname: "Ana, siete años" } },
    ]);
    expect(applied).toBe(0);
  });

  it("keeps the nickname only: age, surname or school never get stored", () => {
    const { content } = apply("family", null, [{ op: "add", data: { nickname: "Sofi", age: 7, surname: "Pérez", school: "Colegio X" } }]);
    expect(content.members).toEqual([{ id: expect.stringMatching(UUID), nickname: "Sofi" }]);
  });
});

describe("followups", () => {
  it("sets the dates from the clock and followup_hours, and restarts the wait once sent", () => {
    const { content } = apply("followups", null, [{ op: "add", data: { topic: "Cotización", contact: "Clínica Norte" } }]);
    const [item] = content.items as DocData["followups"]["items"];
    expect(item).toMatchObject({ status: "pending_send", created_at: "2026-12-09T21:00:00.000Z", next_check_at: "2026-12-11T09:00:00.000Z" });

    const later = ctx({ at: new Date("2026-12-10T15:00:00Z") });
    const sent = apply("followups", content, [{ op: "update", id: item.id, data: { status: "waiting_reply" } }], later);
    expect((sent.content.items as DocData["followups"]["items"])[0].next_check_at).toBe("2026-12-12T03:00:00.000Z");
  });

  it("notes when it was marked done, keeps that date, and clears it if reopened", () => {
    const { content } = apply("followups", null, [{ op: "add", data: { topic: "Cotización", status: "waiting_reply" } }]);
    const [item] = content.items as DocData["followups"]["items"];
    expect(item).not.toHaveProperty("done_at");
    const later = ctx({ at: new Date("2026-12-10T15:00:00Z") });
    const done = apply("followups", content, [{ op: "update", id: item.id, data: { status: "done" } }], later).content;
    expect((done.items as DocData["followups"]["items"])[0].done_at).toBe("2026-12-10T15:00:00.000Z");
    const again = apply("followups", done, [{ op: "update", id: item.id, data: { topic: "Cotización final" } }], ctx({ at: new Date("2026-12-11T15:00:00Z") })).content;
    expect((again.items as DocData["followups"]["items"])[0].done_at).toBe("2026-12-10T15:00:00.000Z");
    const reopened = apply("followups", done, [{ op: "update", id: item.id, data: { status: "waiting_reply" } }], later).content;
    expect((reopened.items as DocData["followups"]["items"])[0]).not.toHaveProperty("done_at");
  });

  it("waits for each contact as long as they usually take (learned followup_hours)", () => {
    const c = ctx({ followupHours: (contact) => (contact === "Carlos" ? 12 : undefined) });
    const { content } = apply("followups", null, [
      { op: "add", data: { topic: "Cotización", contact: "Carlos", status: "waiting_reply" } },
      { op: "add", data: { topic: "Factura", contact: "Clínica Norte", status: "waiting_reply" } },
    ], c);
    expect((content.items as DocData["followups"]["items"]).map((item) => item.next_check_at)).toEqual([
      "2026-12-10T09:00:00.000Z",
      "2026-12-11T09:00:00.000Z",
    ]);
  });
});

describe("a follow-up the person didn't name", () => {
  const item = (n: number, topic: string, contact: string | null, status: "pending_send" | "waiting_reply") => ({
    id: ID(n),
    topic,
    contact,
    status,
    created_at: "2026-12-08T15:00:00.000Z",
    next_check_at: "2026-12-10T15:00:00.000Z",
  });
  const items = (content: unknown) => (content as DocData["followups"]).items.map(({ topic, status }) => [topic, status]);
  const report = { items: [item(1, "Monthly report", null, "pending_send")] };

  it("isn't changed: what they said becomes its own item", () => {
    const { content } = apply("followups", report, [{ op: "update", id: ID(1), words: "I sent Carlos the proposal", data: { status: "waiting_reply" } }]);
    expect(items(content)).toEqual([
      ["Monthly report", "pending_send"],
      ["I sent Carlos the proposal", "waiting_reply"],
    ]);
  });

  it("is changed when their words name its topic or its contact, accents aside", () => {
    const sent = apply("followups", report, [{ op: "update", id: ID(1), words: "ya mandé el reporte", data: { status: "waiting_reply" } }]);
    expect(items(sent.content)).toEqual([["Monthly report", "waiting_reply"]]);
    const clinic = { items: [item(1, "Cotización", "Clínica Norte", "pending_send")] };
    expect(items(apply("followups", clinic, [{ op: "update", id: ID(1), words: "ya le mande a la clinica", data: { status: "waiting_reply" } }]).content)).toEqual([["Cotización", "waiting_reply"]]);
  });

  it("never moves one that was sent back to still to send: that's another one", () => {
    const waiting = { items: [item(1, "Cotización de redes", "Clínica Sol", "waiting_reply")] };
    const { content } = apply("followups", waiting, [{ op: "update", id: ID(1), words: "mándale la cotización al cliente", data: { status: "pending_send" } }]);
    expect(items(content)).toEqual([
      ["Cotización de redes", "waiting_reply"],
      ["mándale la cotización al cliente", "pending_send"],
    ]);
  });

  it("takes \"I already sent it\" for the only one still to send", () => {
    const sent = (current: unknown) => items(apply("followups", current, [{ op: "update", id: ID(1), words: "ya se la mandé", data: { status: "waiting_reply" } }]).content);
    expect(sent(report)).toEqual([["Monthly report", "waiting_reply"]]);
    expect(sent({ items: [...report.items, item(2, "Contrato", null, "pending_send")] })).toEqual([
      ["Monthly report", "pending_send"],
      ["Contrato", "pending_send"],
      ["ya se la mandé", "waiting_reply"],
    ]);
  });

  it("takes an answer without a name only when one thing waits for it", () => {
    const one = { items: [item(1, "Cotización", "Clínica Norte", "waiting_reply"), item(2, "Contrato", null, "pending_send")] };
    const answered = [{ op: "update", id: ID(1), words: "ya me contestaron", data: { status: "done" } }];
    expect(items(apply("followups", one, answered).content)).toEqual([["Cotización", "done"], ["Contrato", "pending_send"]]);
    const two = { items: [...one.items.slice(0, 1), item(2, "Contrato", null, "waiting_reply")] };
    expect(items(apply("followups", two, answered).content).slice(0, 2)).toEqual([["Cotización", "waiting_reply"], ["Contrato", "waiting_reply"]]);
  });
});

describe("nutrition_log", () => {
  it("logs today's meal at the current time and drops kcal in meals mode", () => {
    const { content } = apply("nutrition_log", null, [{ op: "add", data: { label: "Chilaquiles", kcal_est: 640 } }]);
    expect(content.days).toEqual({ "2026-12-09": { meals: [{ id: expect.stringMatching(UUID), time: "15:00", label: "Chilaquiles", source: "text" }] } });
  });

  it("keeps kcal as a rounded estimate in calories mode, and a past time the person gave", () => {
    const c = ctx({ profile: { ...profile, nutrition_mode: "calories", kcal_goal: 2000 } });
    const { content } = apply("nutrition_log", null, [{ op: "add", data: { label: "Torta", time: "13:30", kcal_est: 644 } }], c);
    expect((content.days as DocData["nutrition_log"]["days"])["2026-12-09"].meals[0]).toMatchObject({ time: "13:30", kcal_est: 640 });
  });

  it("keeps only the last 7 days", () => {
    const old: DocData["nutrition_log"] = { days: { "2026-12-01": { meals: [] }, "2026-12-03": { meals: [] } } };
    const { content } = apply("nutrition_log", old, [{ op: "add", data: { label: "Café" } }]);
    expect(Object.keys(content.days as object).sort()).toEqual(["2026-12-03", "2026-12-09"]);
  });
});

describe("calendar_context", () => {
  it("resolves relative dates in code: 'tomorrow' and 'on Friday'", () => {
    const { content } = apply("calendar_context", null, [
      { op: "add", data: { title: "Dentista", day: "tomorrow", start: "10:00", kind: "other" } },
      { op: "add", data: { title: "Festival", day: "friday", kind: "school", bring: ["Disfraz"], member_id: ID(30) } },
      { op: "add", data: { title: "Junta", day: "december_15", kind: "meeting", member_id: ID(77) } },
    ]);
    const events = content.events as DocData["calendar_context"]["events"];
    expect(events.map((e) => [e.title, e.date, e.start, e.member_id])).toEqual([
      ["Dentista", "2026-12-10", "10:00", undefined],
      ["Festival", "2026-12-11", null, ID(30)],
      ["Junta", "2026-12-15", null, undefined],
    ]);
  });

  it("moves an event only when the update names a day, and drops a day it can't read", () => {
    const events: DocData["calendar_context"]["events"] = [{ id: ID(40), date: "2026-12-15", start: "10:00", title: "Dentista", kind: "other", source: "text" }];
    const update = (data: Record<string, unknown>) => apply("calendar_context", { events, recurring: [] }, [{ op: "update", id: ID(40), data }]);
    expect(update({ start: "11:00" }).content.events).toMatchObject([{ date: "2026-12-15", start: "11:00" }]);
    expect(update({ day: "thursday" }).content.events).toMatchObject([{ date: "2026-12-10" }]);
    expect(update({ day: "sometime soon" }).applied).toBe(0);
    expect(update({ day: "february_29" }).content.events).toMatchObject([{ date: "2028-02-29" }]);
  });

  it("takes an empty repeat_days as a one-off event", () => {
    const { content } = apply("calendar_context", null, [{ op: "add", data: { title: "Festival", day: "friday", repeat_days: [] } }]);
    expect(content).toMatchObject({ events: [{ title: "Festival", date: "2026-12-11" }], recurring: [] });
  });

  it("proposes a weekly event instead of activating it", () => {
    const { content } = apply("calendar_context", null, [{ op: "add", data: { title: "Natación", repeat_days: [4, 2, 2], start: "17:00", kind: "activity" } }]);
    expect(content.recurring).toEqual([
      { id: expect.stringMatching(UUID), title: "Natación", days: [2, 4], start: "17:00", kind: "activity", leave_minutes: 0, bring: [], status: "proposed" },
    ]);
  });

  it("sends a confirmed weekly event back for a tap when its day or time changes, not for what to bring", () => {
    const swimming = { id: ID(50), title: "Natación", days: [2, 4], start: "17:00", kind: "activity" as const, leave_minutes: 15, bring: [], status: "active" as const };
    const calendar = { events: [], recurring: [swimming] };
    const update = (data: Record<string, unknown>) =>
      apply("calendar_context", calendar, [{ op: "update", id: ID(50), data }]).content.recurring[0];
    expect(update({ bring: ["Goggles"] })).toMatchObject({ bring: ["Goggles"], status: "active" });
    expect(update({ start: "18:00" })).toMatchObject({ start: "18:00", status: "proposed" });
    expect(update({ repeat_days: [2, 5] })).toMatchObject({ days: [2, 5], status: "proposed" });
    expect(update({ leave_minutes: 30 })).toMatchObject({ leave_minutes: 30, status: "proposed" });
    // The same day and time, said again, changes nothing.
    expect(update({ repeat_days: [4, 2], start: "17:00" })).toMatchObject({ status: "active" });
  });
});

describe("calendar_context payments and flyers", () => {
  type Events = DocData["calendar_context"]["events"];
  const PHOTO = "photos/00000000-0000-4000-8000-0000000000ff.jpg";

  it("resolves a relative due date in code, never after the event, and ignores 'paid' on a new one", () => {
    const { content } = apply("calendar_context", null, [
      { op: "add", data: { title: "Festival", day: "in_9_days", kind: "school", bring: ["Disfraz de animal"], payment_amount: 150, payment_due: "tuesday", paid: true } },
      { op: "add", data: { title: "Excursión", day: "friday", kind: "school", payment_amount: 80, payment_due: "december_30" } },
      { op: "add", data: { title: "Kermés", day: "saturday", kind: "school", payment_amount: 50 } },
    ]);
    expect((content.events as Events).map((e) => [e.title, e.date, e.payment])).toEqual([
      ["Festival", "2026-12-18", { amount: 150, due: "2026-12-15", paid: false }],
      ["Excursión", "2026-12-11", { amount: 80, due: "2026-12-11", paid: false }],
      ["Kermés", "2026-12-12", { amount: 50, due: "2026-12-12", paid: false }],
    ]);
  });

  it("marks a payment as paid, and leaves an event without one alone", () => {
    const events: Events = [
      { id: ID(40), date: "2026-12-18", start: null, title: "Festival", kind: "school", payment: { amount: 150, due: "2026-12-15", paid: false }, source: "flyer" },
      { id: ID(41), date: "2026-12-12", start: null, title: "Junta", kind: "school", source: "text" },
    ];
    const { content } = apply("calendar_context", { events, recurring: [] }, [
      { op: "update", id: ID(40), data: { paid: true } },
      { op: "update", id: ID(41), data: { paid: true } },
    ]);
    expect((content.events as Events).map((e) => e.payment)).toEqual([{ amount: 150, due: "2026-12-15", paid: true }, undefined]);
    const fromPhoto = apply("calendar_context", { events, recurring: [] }, [{ op: "update", id: ID(40), data: { paid: true } }], ctx({ source: "photo" }));
    expect((fromPhoto.content.events as Events)[0].payment?.paid).toBe(false);
  });

  it("refuses an implausible amount and moves a past due date to today", () => {
    const { content, applied } = apply("calendar_context", null, [
      { op: "add", data: { title: "Cuota", day: "in_5_days", payment_amount: 90_000 } },
      { op: "add", data: { title: "Rifa", day: "in_5_days", payment_amount: 20, payment_due: "december_1" } },
    ]);
    expect(applied).toBe(1);
    expect((content.events as Events)[0].payment).toEqual({ amount: 20, due: "2026-12-09", paid: false });
  });

  it("keeps the stored photo only on a one-off event read from a photo", () => {
    const flyer = ctx({ source: "photo", photoKey: PHOTO });
    const { content } = apply("calendar_context", null, [
      { op: "add", data: { title: "Festival", day: "friday", kind: "school" } },
      { op: "add", data: { title: "Natación", repeat_days: [2], start: "17:00", kind: "activity" } },
    ], flyer);
    expect(content.events).toMatchObject([{ title: "Festival", source: "flyer", photo_key: PHOTO }]);
    expect(content.recurring).toEqual([expect.not.objectContaining({ photo_key: expect.anything() })]);
    const typed = apply("calendar_context", null, [{ op: "add", data: { title: "Festival", day: "friday", photo_key: PHOTO } }]);
    expect(typed.content.events).toEqual([expect.not.objectContaining({ photo_key: expect.anything() })]);
  });
});

describe("parking_lot", () => {
  it("takes an idea written in several lines, with the lines as spaces, and an emoji with joiners", () => {
    const { content } = apply("parking_lot", null, [{ op: "add", data: { text: "Vender kits:\n- afinación\r\n- frenos 👨‍👩‍👧" } }]);
    expect((content as unknown as DocData["parking_lot"]).ideas[0].text).toBe("Vender kits: - afinación - frenos 👨‍👩‍👧");
  });

  it("schedules the review for the next Saturday", () => {
    const { content } = apply("parking_lot", null, [{ op: "add", data: { text: "App para recetas" } }]);
    expect((content.ideas as DocData["parking_lot"]["ideas"])[0]).toMatchObject({ review_on: "2026-12-12", created_at: "2026-12-09T21:00:00.000Z" });
    const saturday = ctx({ now: { date: "2026-12-12", minutes: 600, weekday: 6 } });
    const next = apply("parking_lot", null, [{ op: "add", data: { text: "Otra" } }], saturday);
    expect((next.content.ideas as DocData["parking_lot"]["ideas"])[0].review_on).toBe("2026-12-19");
  });

  it("writes an idea of up to 350 characters, leaving room to correct it, and skips a longer one", () => {
    expect(apply("parking_lot", null, [{ op: "add", data: { text: "x".repeat(350) } }]).applied).toBe(1);
    const { applied } = apply("parking_lot", null, [{ op: "add", data: { text: "x".repeat(351) } }]);
    expect(applied).toBe(0);
  });
});
