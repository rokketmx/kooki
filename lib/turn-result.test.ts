import { describe, expect, it } from "vitest";
import { clashKey } from "./clashes";
import type { LoadedDocs } from "./memory/schema";
import type { LocalNow } from "./time";
import { agendaFor, cleanReply, parkedUpdates, triedToFile } from "./turn-result";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
// Wednesday 9 Dec 2026, 12:00.
const NOW: LocalNow = { date: "2026-12-09", minutes: 12 * 60, weekday: 3 };

type Calendar = NonNullable<LoadedDocs["calendar_context"]>;
const pickup: Calendar["recurring"][number] = {
  id: ID(1),
  title: "Salida",
  days: [1, 2, 3, 4, 5],
  start: "14:00",
  kind: "school",
  member_id: ID(9),
  leave_minutes: 20,
  bring: [],
  status: "active",
};
const before: LoadedDocs = {
  family: { members: [{ id: ID(9), nickname: "Mateo" }] },
  calendar_context: { events: [], recurring: [pickup] },
};
const meeting = (id: number, date: string, start: string) => ({ id: ID(id), date, start, title: "Junta", kind: "meeting" as const, source: "text" as const });

describe("agendaFor", () => {
  it("lists the weekly events this turn proposed, with the child's nickname", () => {
    const swimming = { ...pickup, id: ID(2), title: "Natación", days: [2, 4], start: "17:00", status: "proposed" as const };
    const written = { calendar_context: { events: [], recurring: [pickup, swimming] } };
    expect(agendaFor(before, written, NOW).weekly).toEqual([{ id: ID(2), title: "Natación", days: [2, 4], start: "17:00", member: "Mateo" }]);
  });

  it("asks again for a confirmed one the turn moved, and not for one still waiting from before", () => {
    const moved = { calendar_context: { events: [], recurring: [{ ...pickup, start: "13:00", status: "proposed" as const }] } };
    expect(agendaFor(before, moved, NOW).weekly.map((w) => w.start)).toEqual(["13:00"]);
    const waiting: LoadedDocs = { ...before, calendar_context: { events: [], recurring: [{ ...pickup, status: "proposed" }] } };
    expect(agendaFor(waiting, {}, NOW).weekly).toEqual([]);
  });

  it("brings only the clashes this turn created", () => {
    const old = meeting(3, "2026-12-10", "13:30");
    const withOld: LoadedDocs = { ...before, calendar_context: { events: [old], recurring: [pickup] } };
    const written = { calendar_context: { events: [old, meeting(4, "2026-12-11", "14:00")], recurring: [pickup] } };
    expect(agendaFor(withOld, written, NOW).clashes.map((clash) => [clash.date, clashKey(clash)])).toEqual([["2026-12-11", `${ID(1)}|${ID(4)}`]]);
  });

  it("says when to leave for the next trip today, from the documents after the turn", () => {
    expect(agendaFor(before, {}, NOW).leave).toEqual({ title: "Salida", start: "14:00", leave_at: "13:40" });
    // A meeting before it with no travel doesn't hide it.
    const withMeeting = { calendar_context: { events: [meeting(3, "2026-12-09", "12:30")], recurring: [pickup] } };
    expect(agendaFor(before, withMeeting, NOW).leave?.title).toBe("Salida");
    // Past the time to leave there's nothing to say; nor for something with no travel time.
    expect(agendaFor(before, {}, { ...NOW, minutes: 13 * 60 + 45 }).leave).toBeNull();
    const noTravel = { calendar_context: { events: [], recurring: [{ ...pickup, leave_minutes: 0 }] } };
    expect(agendaFor(before, noTravel, NOW).leave).toBeNull();
  });

  it("is empty without a calendar", () => {
    expect(agendaFor({}, {}, NOW)).toEqual({ weekly: [], clashes: [], leave: null });
  });
});

describe("cleanReply", () => {
  const text = (value: string, said: string | null) => cleanReply({ text: value }, [], said).text;

  it("drops a currency the person didn't write, and keeps the one they did", () => {
    expect(text("Anotado: 80 euros para el miércoles", "cooperación de 80 para el miércoles")).toBe("Anotado: 80 para el miércoles");
    expect(text("Noted: €80 and 20€", "80 and 20")).toBe("Noted: 80 and 20");
    expect(text("Anotado: 80 pesos", "son 80 pesos")).toBe("Anotado: 80 pesos");
    expect(text("Anotado: 500 pesos", "son $500")).toBe("Anotado: 500 pesos");
    expect(text("Anotado: 500 euros", "son $500")).toBe("Anotado: 500");
    expect(text("Noted: $80", "80")).toBe("Noted: $80");
    expect(cleanReply({ text: "Ok", next_action: { title: "Pagar 80 EUR", minutes: 5 } }, [], "80").next_action).toEqual({ title: "Pagar 80", minutes: 5 });
  });

  it("touches no amount when there's no text to compare, and no word that isn't a currency", () => {
    expect(text("Cuota de 80 euros", null)).toBe("Cuota de 80 euros");
    expect(text("Anotado: 3 europeos y 2 librerías", "hola")).toBe("Anotado: 3 europeos y 2 librerías");
  });

  it("keeps questions out of the text: there's one at most, and it has its own place", () => {
    expect(text("Anoté el café y tu desayuno. ¿Quieres revisar la junta de hoy antes de que empiece?", "x")).toBe("Anoté el café y tu desayuno.");
    expect(text("Noted. Want to check it? It's on Friday.", "x")).toBe("Noted. It's on Friday.");
    expect(text("¿Qué sigue? Tu junta a las 13:00", "x")).toBe("Tu junta a las 13:00");
    expect(text("¿Te refieres a la luz o al internet?", "x")).toBe("¿Te refieres a la luz o al internet?");
  });

  it("leaves the text empty when the model gave none, so the card says it", () => {
    expect(text("", "pan")).toBe("");
  });
});

describe("triedToFile", () => {
  it("names only known documents and operations, never what the person said", () => {
    const tried = triedToFile([
      { doc: "household", op: "add", words: "ya pagué la luz", data: { name: "Luz" } },
      { doc: "ya pagué la luz", op: "add", data: {} },
      { doc: "groceries", op: "ya pagué la luz", data: {} },
    ]);
    expect(tried).toEqual(["household/add"]);
  });
});

describe("parkedUpdates", () => {
  const texts = (input: string) => parkedUpdates(input).map((update) => update.data?.text as string);

  it("keeps a long capture whole, in ideas of 350 characters at most, cut between sentences", () => {
    // Two sentences fill a piece: the cut falls between them.
    const sentence = `Quiero vender kits de afinación ${"y probar en el mercado ".repeat(4)}${"x".repeat(2)}. `.padStart(126, "a");
    const input = `${sentence.repeat(15)}\nY otra idea al final`;
    const parts = texts(input);
    expect(parts.every((part) => part.length <= 350)).toBe(true);
    expect(parts.join(" ")).toBe(input.replace(/\s+/g, " ").trim());
    expect(parts[0].endsWith(".")).toBe(true);
    expect(parts.length).toBeLessThanOrEqual(8);
    expect(texts("palabras sueltas y frases cortas. ".repeat(59)).length).toBeLessThanOrEqual(8);
  });

  it("cuts a text without sentences between words, and a word with no spaces where it must", () => {
    expect(texts("palabra ".repeat(60)).every((part) => part.length <= 350 && !part.startsWith(" "))).toBe(true);
    expect(texts("x".repeat(800)).map((part) => part.length)).toEqual([350, 350, 100]);
    expect(texts("una idea")).toEqual(["una idea"]);
  });
});
