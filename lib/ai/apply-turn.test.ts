import { describe, expect, it } from "vitest";
import { applyTurnOutput } from "./apply-turn";

// What the code settles from how the person said it, whatever the model filled in.
const settled = (update: Record<string, unknown>) => {
  const parsed = applyTurnOutput.parse({ intent: "chat", state_updates: [update], assistant_reply: { text: "Ok." } });
  return parsed.state_updates[0];
};
const followup = (said_as: string, data: Record<string, unknown> = {}, words = "la cotización") =>
  settled({ words, said_as, doc: "followups", op: "update", id: "x", data }).data?.status;

describe("how it was said", () => {
  it("never takes what's still to do as bought, paid or done", () => {
    expect(settled({ said_as: "still_to_do", doc: "groceries", op: "update", id: "x", data: { on_list: true, bought_today: true } }).data).toEqual({ on_list: true });
    expect(settled({ said_as: "still_to_do", doc: "household", op: "update", id: "x", data: { done_today: true } }).data).toEqual({});
    expect(settled({ said_as: "still_to_do", doc: "calendar_context", op: "update", id: "x", data: { paid: true } }).data).toEqual({});
    expect(settled({ said_as: "already_done", doc: "calendar_context", op: "update", id: "x", data: { paid: true } }).data).toEqual({ paid: true });
  });

  it("marks a chore the person did, even when the model left the field out", () => {
    expect(settled({ said_as: "already_done", doc: "household", op: "add", data: { name: "Luz" } }).data).toEqual({ name: "Luz", done_today: true });
  });

  it("gives a follow-up the status that goes with it", () => {
    expect(followup("still_to_do", { status: "done" })).toBe("pending_send");
    expect(followup("waiting_for_someone", { status: "pending_send" })).toBe("waiting_reply");
    expect(followup("they_answered")).toBe("done");
    expect(followup("already_done", { status: "pending_send" })).toBe("waiting_reply");
    expect(followup("already_done", { status: "done" })).toBe("done");
    expect(followup("other")).toBeUndefined();
  });

  it("reads a wait from the words themselves, only when they open with it", () => {
    for (const words of ["waiting to hear back from the landlord", "I’m still waiting on Ana", "Sigo esperando a la clínica", "esperando respuesta"]) {
      expect(followup("still_to_do", {}, words)).toBe("waiting_reply");
    }
    expect(followup("they_answered", {}, "waiting for Ana? she replied")).toBe("done");
    expect(followup("still_to_do", {}, "send the quote, they're waiting for it")).toBe("pending_send");
  });

  it("puts a follow-up with a day and a time in the calendar, where clashes are seen", () => {
    const call = { words: "call the clinic on Thursday at 13:30", said_as: "still_to_do", doc: "followups", op: "add" };
    expect(settled({ ...call, data: { topic: "Call with the clinic", day: "thursday", start: "13:30" } })).toEqual({
      doc: "calendar_context",
      op: "add",
      data: { title: "Call with the clinic", kind: "meeting", day: "thursday", start: "13:30" },
    });
    expect(settled({ ...call, data: { day: "thursday", start: "13:30" } }).data).toMatchObject({ title: call.words });
    // Without a time, or a day the code can read, it stays a follow-up.
    expect(settled({ ...call, data: { topic: "Call", day: "thursday" } }).doc).toBe("followups");
    expect(settled({ ...call, data: { topic: "Call", day: "soon", start: "13:30" } }).doc).toBe("followups");
  });

  it("takes the number the person said over a weekday they didn't", () => {
    const day = (words: string, said = "thursday_next_week") =>
      settled({ words, said_as: "still_to_do", doc: "calendar_context", op: "add", data: { title: "Junta", day: said } }).data?.day;
    expect(day("el 30 junta con el contador a las 9")).toBe("day_30");
    expect(day("meeting on the 30th at 9", "Wednesday")).toBe("day_30");
    expect(day("30 junta con el contador a las 9")).toBe("day_30");
    // Another day is named, it has its month, it isn't a day, or there are two.
    expect(day("kermés el viernes, el pago es el 30", "friday")).toBe("friday");
    expect(day("el 6 de enero es la rosca", "wednesday")).toBe("wednesday");
    expect(day("the 3 kids have a game", "saturday")).toBe("saturday");
    expect(day("del 28 al 30, o el 28 o el 30", "monday")).toBe("monday");
    expect(day("el 99 algo", "monday")).toBe("monday");
    expect(day("2.5 horas de junta", "monday")).toBe("monday");
    expect(day("9:30 dentista", "monday")).toBe("monday");
    // The model's own reading stays when it isn't a weekday.
    expect(day("el 30 junta", "december_30")).toBe("december_30");
  });

  it("files something bought as a grocery, never as a chore that's done", () => {
    const bought = (words: string) => settled({ words, said_as: "already_done", doc: "household", op: "update", id: "x", data: { done_today: true } });
    for (const words of ["ya compré jabón de trastes", "compré el jabón de trastes"]) {
      expect(bought(words)).toMatchObject({ doc: "groceries", op: "add", data: { name: "jabón de trastes", bought_today: true } });
    }
    expect(bought("I just bought some dish soap")).toMatchObject({ doc: "groceries", op: "add", data: { name: "dish soap", bought_today: true } });
    expect(bought("I’ve already bought dish soap")).toMatchObject({ doc: "groceries", data: { name: "dish soap" } });
    expect(bought("ya compré pan".normalize("NFD"))).toMatchObject({ doc: "groceries", data: { name: "pan" } });
    expect(bought("ya compré el súper")).toMatchObject({ doc: "household", op: "update" });
    expect(bought("lavé la ropa que compré")).toMatchObject({ doc: "household", op: "update", data: { done_today: true } });
  });

  it("names a new chore after the person's words when the model gave it no name", () => {
    expect(settled({ words: "hay que limpiar el baño", said_as: "still_to_do", doc: "household", op: "add" }).data).toEqual({ name: "hay que limpiar el baño" });
    expect(settled({ words: "ya pagué la luz", said_as: "already_done", doc: "household", op: "add" }).data).toEqual({ name: "ya pagué la luz", done_today: true });
    // An update keeps the name it has.
    expect(settled({ words: "lavé la ropa", said_as: "already_done", doc: "household", op: "update", id: "x" }).data).toEqual({ done_today: true });
  });

  it("names a new grocery after the person's words when the model gave it no name", () => {
    expect(settled({ words: "we're out of coffee", said_as: "still_to_do", doc: "groceries", op: "add" }).data).toEqual({ name: "we're out of coffee", on_list: true });
    expect(settled({ words: "café", said_as: "still_to_do", doc: "groceries", op: "add", data: { name: "Café" } }).data).toEqual({ name: "Café", on_list: true });
  });

  it("keeps at most 80 characters of their words", () => {
    expect(settled({ words: "x".repeat(500), said_as: "other", doc: "followups", op: "add" }).words).toHaveLength(80);
  });

  it("works without the words or with an unknown way of saying it", () => {
    expect(settled({ said_as: "maybe", words: 5, doc: "groceries", op: "add", data: { name: "Pan", bought_today: true } })).toEqual({
      doc: "groceries",
      op: "add",
      data: { name: "Pan", bought_today: true },
    });
  });
});

describe("a turn the model didn't answer", () => {
  it("keeps what was filed, and refuses it when nothing was", () => {
    const filed = { intent: "school", state_updates: [{ doc: "groceries", op: "add", data: { name: "Pan" } }] };
    expect(applyTurnOutput.parse(filed)).toMatchObject({ state_updates: [{ data: { name: "Pan" } }], assistant_reply: { text: "" } });
    expect(applyTurnOutput.safeParse({ intent: "chat", state_updates: [] }).success).toBe(false);
  });
});
