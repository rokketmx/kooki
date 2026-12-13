import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MODEL_DOCS } from "@/lib/ai/apply-turn";
import { DOC_SCHEMAS, type LoadedDocs } from "@/lib/memory/schema";
import { fitSteps } from "@/lib/breakdown";
import { pickScripted, playScripted, readDemoAnswer, readDemoBreakdown, scriptedFile, scriptedSteps, type ScriptedEntry } from "./scripted";
import { agendaFor } from "@/lib/turn-result";
import { localNow } from "@/lib/time";
import { resolveSeed } from "./seed";

// Wednesday 9 Dec 2026, 12:00 local time: the seed's last meal was 5 h ago.
const NOW = new Date(2026, 11, 9, 12, 0);
const file = scriptedFile.parse(JSON.parse(readFileSync("public/demo/scripted.json", "utf8")));

function seedDocs(locale: "es" | "en"): LoadedDocs {
  const docs = resolveSeed(JSON.parse(readFileSync(`public/demo/seed.${locale}.json`, "utf8")), NOW) as LoadedDocs;
  // The seed is resolved in this machine's time zone: read it in the same one.
  return { ...docs, profile_rules: { ...docs.profile_rules!, tz: Intl.DateTimeFormat().resolvedOptions().timeZone } };
}

it("both languages have the same entries, in the same order, ending with the generic one", () => {
  const shape = (entries: ScriptedEntry[]) => entries.map((e) => [e.id, e.sample, e.photo, e.park_input, e.intent, e.assistant_reply.hint_type]);
  expect(shape(file.es)).toEqual(shape(file.en));
  expect(file.es.at(-1)?.id).toBe("generic");
});

describe.each(["es", "en"] as const)("public/demo/scripted.json (%s)", (locale) => {
  const entries = file[locale];
  const docs = seedDocs(locale);

  it.each(entries.map((e) => [e.id, e]))("%s applies cleanly to the seed and gives a valid Now Card", (_, entry) => {
    const input = { text: entry.park_input ? "algo que no sé dónde poner" : "", photo: !!(entry.sample || entry.photo) };
    const turn = playScripted(entry, input, docs, NOW);
    const touched = new Set([...entry.state_updates.map((u) => u.doc), ...(entry.park_input ? ["parking_lot"] : [])]);
    expect(Object.keys(turn.docs).sort()).toEqual([...touched].sort());
    for (const doc of MODEL_DOCS) {
      if (turn.docs[doc] !== undefined) expect(DOC_SCHEMAS[doc].safeParse(turn.docs[doc]).success, doc).toBe(true);
    }
    // A scripted question always comes with its hint, so "Why?" has evidence to show.
    if (entry.assistant_reply.question) {
      expect(turn.reply.question).toMatch(/^[^{}]+$/);
      expect(turn.reply.hint?.type).toBe(entry.assistant_reply.hint_type);
    }
    expect(turn.reply.text).toBe(entry.assistant_reply.text);
  });

  it("the flyer adds the school play with its fee and costume, and the Now Card lists both", () => {
    const turn = playScripted(pickScripted(entries, { text: "", photo: true, sample: "flyer" }), { text: "", photo: true }, docs, NOW);
    expect(turn.deadlines.map((d) => [d.kind, d.amount ?? d.bring])).toEqual([
      ["payment", 100],
      ["bring", locale === "es" ? "Disfraz de pirata" : "Pirate costume"],
    ]);
    // Wednesday: the fee is due today and the play is on Friday.
    expect(turn.deadlines.map((d) => d.date)).toEqual(["2026-12-09", "2026-12-11"]);
  });

  it("milk goes on the list, and the question is about the coffee that's due", () => {
    const turn = playScripted(pickScripted(entries, { text: locale === "es" ? "Se acabó la LECHE" : "Out of MILK", photo: false }), { text: "", photo: false }, docs, NOW);
    const milk = (turn.docs.groceries as LoadedDocs["groceries"])!.items.find((i) => i.id === "9f5aa45a-9373-4479-ba4c-006881196398");
    expect(milk?.status).toBe("on_list");
    expect(turn.reply.hint?.evidence[0]?.fields).toMatchObject({ name: locale === "es" ? "Café en grano" : "Coffee beans", last_purchase_days_ago: 16, avg_cycle_days: 14 });
  });
  it("an English class is proposed every Monday and Wednesday, waiting for a tap", () => {
    const turn = playScripted(pickScripted(entries, { text: locale === "es" ? "Mateo tiene clase de inglés" : "Mateo has English class", photo: false }), { text: "", photo: false }, docs, NOW);
    const agenda = agendaFor(docs, turn.docs, localNow(NOW, docs.profile_rules!.tz));
    expect(agenda.weekly).toEqual([expect.objectContaining({ days: [1, 3], start: "16:00", member: "Mateo" })]);
  });

  it("doing the colored laundry today restarts its cycle (I7)", () => {
    const turn = playScripted(pickScripted(entries, { text: locale === "es" ? "Ya lavé la ropa" : "Did the laundry", photo: false }), { text: "", photo: false }, docs, NOW);
    const laundry = (turn.docs.household as LoadedDocs["household"])!.chores.find((c) => c.id === "de5e9dd3-88e2-49a7-b604-b2a61c828c79");
    expect(laundry?.history.at(-1)).toBe(localNow(NOW, docs.profile_rules!.tz).date);
    expect(laundry?.status).toBe("ok");
  });

  it("a call on Thursday at 13:30 clashes with the pickup, and the question is about it", () => {
    const turn = playScripted(pickScripted(entries, { text: locale === "es" ? "llamada con la clínica" : "call with the clinic", photo: false }), { text: "", photo: false }, docs, NOW);
    const agenda = agendaFor(docs, turn.docs, localNow(NOW, docs.profile_rules!.tz));
    expect(agenda.clashes.map((clash) => [clash.date, clash.first.start, clash.second.start])).toEqual([["2026-12-10", "13:30", "14:00"]]);
    expect(turn.reply.hint?.type).toBe("schedule_clash");
    expect(turn.reply.hint?.evidence.map((e) => e.fields.start)).toEqual(["13:30", "14:00"]);
  });
});

describe("pickScripted", () => {
  const entries = file.es;
  const pick = (input: Parameters<typeof pickScripted>[1]) => pickScripted(entries, input).id;

  it("a sample photo picks its own entry, whatever the text says", () => {
    expect(pick({ text: "se acabó la leche", photo: true, sample: "flyer" })).toBe("flyer");
    expect(pick({ text: "", photo: true, sample: "meal" })).toBe("meal");
  });

  it("any other photo without text gets the photo entry; with text, the text decides", () => {
    expect(pick({ text: "", photo: true })).toBe("photo");
    expect(pick({ text: "Recuérdame la cotización", photo: true })).toBe("followup");
  });

  it("matches words without caring about accents or case, and falls back to the generic entry", () => {
    expect(pick({ text: "Hazlo MÁS PEQUEÑO", photo: false })).toBe("breakdown");
    expect(pickScripted(file.en, { text: "I can’t start", photo: false }).id).toBe("breakdown");
    expect(pick({ text: "Se me ocurrió algo", photo: false })).toBe("idea");
    expect(pick({ text: "hablar con la vecina", photo: false })).toBe("generic");
  });
});

describe("readDemoAnswer", () => {
  const turn = playScripted(pickScripted(file.es, { text: "", photo: true, sample: "flyer" }), { text: "", photo: true }, seedDocs("es"), NOW);
  const answer = JSON.parse(JSON.stringify({ mode: "ai", ...turn }));

  it("takes a well-formed answer from the server", () => {
    expect(readDemoAnswer(answer)).toEqual(turn);
  });

  it("turns down the scripted mode and anything malformed, so the browser plays its own reply", () => {
    expect(readDemoAnswer({ mode: "scripted" })).toBeNull();
    expect(readDemoAnswer({ ...answer, reply: { ...answer.reply, text: 42 } })).toBeNull();
    expect(readDemoAnswer({ ...answer, deadlines: [{ kind: "nag" }] })).toBeNull();
    expect(readDemoAnswer(null)).toBeNull();
  });
});

describe("scripted steps", () => {
  it("has 3 steps for each locale that fit the demo's 25 free minutes", () => {
    const steps = scriptedSteps.parse(JSON.parse(readFileSync("public/demo/breakdown.json", "utf8")));
    for (const list of [steps.es, steps.en]) expect(fitSteps(list, 25)).toEqual({ steps: list, fits: true });
  });

  it("reads only a well-formed server answer", () => {
    const steps = [1, 2, 3].map((n) => ({ title: `Step ${n}`, minutes: n }));
    expect(readDemoBreakdown({ mode: "ai", steps, fits: true, free_minutes: 25 })).toEqual({ steps, fits: true, freeMinutes: 25 });
    expect(readDemoBreakdown({ mode: "scripted" })).toBeNull();
    expect(readDemoBreakdown({ mode: "ai", steps: steps.slice(0, 2), fits: true, free_minutes: 25 })).toBeNull();
  });
});
