import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

// USER-FLOWS A2a, G and I4: a judge tries the demo on a phone, with no account. In e2e the model id
// doesn't exist, so every turn ends in a scripted reply: through the server (session, cap, fallback)
// or, with the demo API out of reach, straight from the browser.

test("A2a: the demo of Alex works without the backend, keeps changes and starts over", async ({ page }) => {
  await page.route("http://localhost:3001/**", (route) => route.abort());
  const backendCalls: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith("http://localhost:3001")) backendCalls.push(request.url());
  });

  await page.goto("/es");
  await page.getByRole("link", { name: "Probar la demo", exact: true }).click();
  await expect(page).toHaveURL(/\/es\/demo$/);
  await expect(page.getByRole("heading", { name: "La memoria de Alex" })).toBeVisible();
  await expect(page.getByText("Te llamo Alex.")).toBeVisible();
  for (const doc of ["Súper", "Seguimientos", "Agenda", "Familia", "Lo que aprendí de ti"]) {
    await expect(page.getByRole("heading", { name: doc, exact: true })).toBeVisible();
  }
  // The demo has no settings to go to.
  await expect(page.getByRole("link", { name: "Cambiar en Ajustes" })).toHaveCount(0);

  await page.getByRole("button", { name: "Editar: Café en grano" }).click();
  const name = page.getByRole("textbox", { name: "Nombre", exact: true });
  await name.fill("Café molido");
  // The capture box has its own "Guardar": use the one of the item being edited.
  await page.locator("form", { has: name }).getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Café molido", { exact: true })).toBeVisible();

  const mole = "Probar la receta de mole de la abuela";
  await page.getByRole("button", { name: `Borrar: ${mole}` }).click();
  await page.getByRole("button", { name: `Sí, borrar: ${mole}` }).click();
  await expect(page.getByText(mole, { exact: true })).toHaveCount(0);

  // The changes stay in this browser.
  await page.reload();
  await expect(page.getByText("Café molido", { exact: true })).toBeVisible();
  await expect(page.getByText(mole, { exact: true })).toHaveCount(0);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exportar (JSON)" }).click(),
  ]);
  const exported = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(exported.demo).toBe(true);
  expect(exported.memory).toHaveLength(9);

  await page.getByRole("button", { name: "Empezar de nuevo" }).click();
  await expect(page.getByText("Listo: la demo volvió al inicio.")).toBeVisible();
  await expect(page.getByText("Café en grano", { exact: true })).toBeVisible();
  await expect(page.getByText(mole, { exact: true })).toBeVisible();

  expect(backendCalls).toEqual([]);
});

test("A2a: a long idea wraps while it's edited, counts down near its limit, never drops a key and Enter saves it", async ({ page }) => {
  await page.goto("/es/demo");
  await page.getByRole("button", { name: "Editar: App para turnarnos el carpool de la escuela" }).click();
  const idea = page.getByRole("textbox", { name: "Idea", exact: true });
  await expect(idea).toHaveJSProperty("tagName", "TEXTAREA");

  // A line break from a paste becomes a space: the memory keeps one line.
  await idea.fill("App de carpool\npara la escuela");
  await expect(idea).toHaveValue("App de carpool para la escuela");

  // Near the limit it counts down. At the limit a space still goes in (Android used to drop it): a note
  // says how much to remove, and Enter doesn't save until it fits.
  await idea.fill(`App de carpool ${"y más ".repeat(70)}`.slice(0, 398));
  await expect(page.getByText("Quedan 2 caracteres.")).toBeVisible();
  await idea.press("End");
  await idea.pressSequentially("ab z");
  await expect(idea).toHaveValue(/ab z$/);
  const over = page.getByText("Sobran 2 caracteres: quita algunos para guardar.");
  await expect(over).toBeVisible();
  await expect(idea).toHaveAccessibleDescription(/Sobran 2 caracteres/);
  await idea.press("Enter");
  await expect(idea).toBeVisible();
  await idea.press("Control+Home");
  await idea.press("Delete");
  await idea.press("Delete");
  await expect(over).toHaveCount(0);
  await expect(page.getByText("Ya está lleno.")).toBeVisible();

  await idea.press("Enter");
  await expect(idea).toHaveCount(0);
  await expect(page.getByText(/^p de carpool y más .*ab z$/)).toBeVisible();
});

test("A2a: the demo speaks English too", async ({ page }) => {
  await page.goto("/en");
  await page.getByRole("link", { name: "Try the demo", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Alex's memory" })).toBeVisible();
  await expect(page.getByText("Coffee beans", { exact: true })).toBeVisible();
});

test("I4: the sample flyer becomes the school play, with its fee and costume, in Alex's memory", async ({ page }) => {
  await page.goto("/es/demo");
  await page.getByRole("button", { name: "Usar la circular de ejemplo" }).click();
  await expect(page.getByRole("img", { name: "La foto que vas a guardar" })).toBeVisible();

  const session = page.waitForResponse("**/api/demo/session");
  const turn = page.waitForResponse("**/api/demo/turn");
  await page.getByRole("button", { name: "Guardar" }).click();
  expect((await session).status()).toBe(200);
  expect(await (await turn).json()).toEqual({ mode: "scripted" });

  await expect(page.getByText("Leí la circular: obra de teatro el viernes a las 12:00.", { exact: false })).toBeVisible();
  await expect(page.getByText("Apartar los $100 de la cuota", { exact: true })).toBeVisible();
  await expect(page.getByText("2 min", { exact: true })).toBeVisible();
  const dated = page.getByRole("list", { name: "Lo que anoté con fecha" });
  await expect(dated.getByText(/^Anotado: el pago de Obra de teatro \(\$100\) vence /)).toBeVisible();
  await expect(dated.getByText(/hay que llevar Disfraz de pirata\.$/)).toBeVisible();
  await expect(page.getByRole("img", { name: "La foto que vas a guardar" })).toHaveCount(0);

  const agenda = page.locator("section", { has: page.getByRole("heading", { name: "Agenda", exact: true }) });
  await expect(agenda.getByText("Obra de teatro", { exact: true })).toBeVisible();
  // It stays in this browser.
  await page.reload();
  await expect(agenda.getByText("Obra de teatro", { exact: true })).toBeVisible();
});

test("A2a: a text capture gets one action and a question, and \"Why?\" shows the evidence", async ({ page }) => {
  await page.goto("/es/demo");
  await page.getByRole("textbox", { name: "¿Qué traes en la cabeza?" }).fill("Se acabó la leche");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Anoté la leche en la lista del súper.")).toBeVisible();
  await expect(page.getByText("¿Agrego también Café en grano a la lista?")).toBeVisible();
  await page.getByRole("button", { name: "¿Por qué me preguntas esto?" }).click();
  await expect(page.getByText("Café en grano: lo compraste hace 16 días y sueles comprarlo cada 14 días.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "¿Qué traes en la cabeza?" })).toHaveValue("");
});

test("G: with the demo API out of reach, a capture still gets its answer and lands in memory", async ({ page }) => {
  await page.route("**/api/demo/**", (route) => route.abort());
  await page.goto("/en/demo");
  const idea = "Idea: a lemonade stand for the school fair";
  await page.getByRole("textbox", { name: "What's on your mind?" }).fill(idea);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("I parked your idea.", { exact: false })).toBeVisible();
  await expect(page.getByText(idea, { exact: true })).toBeVisible();
});

test("D: after an idea, Alex reviews the ideas one at a time and starts with one, right there", async ({ page }) => {
  await page.route("**/api/demo/**", (route) => route.abort());
  await page.goto("/en/demo");
  await page.getByRole("textbox", { name: "What's on your mind?" }).fill("Idea: a lemonade stand for the school fair");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "See my ideas, one at a time" }).click();
  // Alex had 2 ideas parked; with this one, 3.
  const idea = page.getByRole("region", { name: /^One idea at a time \(\d of 3\)$/ });
  await expect(idea.getByRole("heading", { name: "One idea at a time (1 of 3)" })).toBeVisible();
  await idea.getByRole("button", { name: "Later" }).click();
  await expect(idea.getByRole("heading", { name: "One idea at a time (2 of 3)" })).toBeVisible();
  await expect(idea.getByText("Saved. It comes back on Saturday.")).toBeVisible();
  await idea.getByRole("button", { name: "Let it go" }).click();
  await expect(idea.getByRole("heading", { name: "One idea at a time (3 of 3)" })).toBeVisible();
  await expect(idea.getByText("It's in Archived, in My memory.")).toBeVisible();
  const chosen = (await idea.locator("p.text-2xl").textContent()) ?? "";
  await idea.getByRole("button", { name: "Start with this one" }).click();
  // The review ends: the idea is the next action, with its "Make it smaller", on the same card.
  await expect(page.getByText("Starting with", { exact: true })).toBeVisible();
  // The idea is also listed in Alex's memory, further down: the first one is on the card.
  await expect(page.getByText(chosen, { exact: true }).first()).toBeFocused();
  await expect(idea).toBeHidden();
  await page.getByRole("button", { name: "Make it smaller" }).click();
  await expect(page.getByText("Step 1 of 3")).toBeVisible();
  await expect(page.getByText("Archived (1)")).toBeVisible();
});

test("D: leaving every idea for later ends the review without guilt", async ({ page }) => {
  await page.route("**/api/demo/**", (route) => route.abort());
  await page.goto("/en/demo");
  await page.getByRole("textbox", { name: "What's on your mind?" }).fill("Idea: a lemonade stand for the school fair");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "See my ideas, one at a time" }).click();
  for (const n of [1, 2, 3]) {
    await expect(page.getByRole("heading", { name: `One idea at a time (${n} of 3)` })).toBeVisible();
    await page.getByRole("button", { name: "Later" }).click();
  }
  await expect(page.getByText("Done, you went through your ideas. The ones you left for later come back on Saturday.")).toBeFocused();
});

test("D3: \"Make it smaller\" gives 3 steps that fit before the meeting, one at a time", async ({ page }) => {
  await page.goto("/en/demo");
  await page.getByRole("textbox", { name: "What's on your mind?" }).fill("I can't start the report");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Open the document and write only the title", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Make it smaller" }).click();
  // Alex's supplier meeting is about 25 minutes away.
  await expect(page.getByText(/^You have 2\d min free before what's next\.$/)).toBeVisible();
  await expect(page.getByText(/^These 3 steps fit in the 2\d free minutes you have\.$/)).toBeVisible();
  // Only the step at hand shows; "Done" brings the next one up and keeps the first above, ticked.
  await expect(page.getByText("Step 1 of 3")).toBeVisible();
  await expect(page.getByText(/Do only the first bit/)).toHaveCount(0);
  await page.getByRole("button", { name: "Done: Gather what you need in one place" }).click();
  await expect(page.getByText("Step 2 of 3")).toBeVisible();
  await expect(page.getByText(/Do only the first bit, even if it's rough · 5 min$/)).toBeFocused();
  const undo = page.getByRole("button", { name: "Undo: Gather what you need in one place" });
  await expect(undo).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Done: Do only the first bit, even if it's rough" }).click();
  await page.getByRole("button", { name: "Done: Write down where you stopped" }).click();
  await expect(page.getByText("Done: you did all 3 steps.")).toBeFocused();
});

test("I3b: opening kooki shows the one thing to pick up; its steps survive a reload and it closes in one tap", async ({ page }) => {
  // A Thursday: Alex's ideas come up for review on Saturday, so the follow-ups lead.
  await page.clock.setFixedTime(new Date("2026-12-17T16:00:00Z"));
  await page.goto("/es/demo");
  const card = page.getByRole("region", { name: "Ahora" });
  // Alex's follow-up with Clínica Sol was due 2 hours ago: no model call to bring it up.
  await expect(card.getByText("Revisa si Clínica Sol ya respondió: Cotización de redes")).toBeVisible();
  await expect(card.getByText(/^De tus seguimientos · lo anotaste el /)).toBeVisible();
  await card.getByRole("button", { name: "Hazlo más pequeño" }).click();
  await card.getByRole("button", { name: "Hecho: Juntar lo que necesitas en un solo lugar" }).click();
  await expect(card.getByText("Paso 2 de 3")).toBeVisible();

  // A reload keeps the steps where they were.
  await page.reload();
  await expect(card.getByText("Paso 2 de 3")).toBeVisible();
  await card.getByRole("button", { name: "Hecho: Hacer solo la primera parte, aunque quede fea" }).click();
  await card.getByRole("button", { name: "Hecho: Anotar dónde te quedaste" }).click();
  await expect(card.getByText("Listo: hiciste los 3 pasos.")).toBeVisible();
  await expect(card.getByText("¿Ya quedó todo?")).toBeVisible();

  // "Ya lo hice" closes it with no typing, and the card moves on to what's next: Alex's ideas (the
  // monthly report is for tomorrow).
  await card.getByRole("button", { name: "Ya lo hice: Revisa si Clínica Sol ya respondió: Cotización de redes" }).click();
  await expect(card.getByText("Listo, lo quité de tus pendientes.")).toBeVisible();
  await expect(card.getByText("Tienes 2 ideas guardadas.")).toBeVisible();
  await expect(card.getByText("Paso 2 de 3")).toHaveCount(0);
  await page.reload();
  await expect(card.getByText("Revisa si Clínica Sol ya respondió: Cotización de redes")).toHaveCount(0);

  // Once a capture is answered, its Now Card has the one action: this card steps aside.
  await page.getByRole("textbox", { name: "¿Qué traes en la cabeza?" }).fill("no puedo empezar el reporte");
  await page.getByRole("button", { name: "Guardar", exact: true }).first().click();
  await expect(card).toHaveCount(0);
});

test("I3b: \"Mañana\" leaves the follow-up for tomorrow in one tap, and the card moves on", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-17T16:00:00Z"));
  await page.goto("/es/demo");
  const card = page.getByRole("region", { name: "Ahora" });
  await card.getByRole("button", { name: "Dejar para mañana: Revisa si Clínica Sol ya respondió: Cotización de redes" }).click();
  await expect(card.getByText("Queda para mañana.")).toBeVisible();
  await expect(card.getByText("Tienes 2 ideas guardadas.")).toBeVisible();
  await page.reload();
  await expect(card.getByText("Tienes 2 ideas guardadas.")).toBeVisible();
  await expect(card.getByText("Revisa si Clínica Sol ya respondió: Cotización de redes")).toHaveCount(0);
});

test("D: an idea picked from the card closes like a follow-up: its steps, then \"Ya lo hice\" or \"Después\"", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-17T16:00:00Z"));
  await page.goto("/es/demo");
  const card = page.getByRole("region", { name: "Ahora" });
  await card.getByRole("button", { name: "Dejar para mañana: Revisa si Clínica Sol ya respondió: Cotización de redes" }).click();
  await card.getByRole("button", { name: "Ver mis ideas, una a la vez" }).click();
  await card.getByRole("button", { name: "Empezar con esta" }).click();
  await expect(card.getByText("Empiezas con")).toBeVisible();

  // Its steps one at a time; once they're all done the card asks about the whole thing.
  await card.getByRole("button", { name: "Hazlo más pequeño" }).click();
  // While there are steps, the step's "Hecho" is the way forward: "Ya lo hice" waits for the end.
  await expect(card.getByRole("button", { name: /^Ya lo hice: / })).toHaveCount(0);
  await card.getByRole("button", { name: "Hecho: Juntar lo que necesitas en un solo lugar" }).click();
  // A reload (or the phone closing the app) brings the card back to the idea and its step.
  await page.reload();
  await expect(card.getByText("Empiezas con")).toBeVisible();
  await expect(card.getByText("Paso 2 de 3")).toBeVisible();
  for (const step of ["Hacer solo la primera parte, aunque quede fea", "Anotar dónde te quedaste"]) {
    await card.getByRole("button", { name: `Hecho: ${step}` }).click();
  }
  await expect(card.getByText("Listo: hiciste los 3 pasos.")).toBeVisible();
  await expect(card.getByText("¿Ya quedó todo?")).toBeVisible();
  await page.reload();
  await expect(card.getByText("¿Ya quedó todo?")).toBeVisible();

  // "Ya lo hice" files it in Archived, and the card moves on to the other idea.
  await card.getByRole("button", { name: /^Ya lo hice: / }).click();
  await expect(card.getByText("Listo, la marqué como hecha. La encuentras en Archivado, en Mi memoria.")).toBeVisible();
  await expect(card.getByText("Tienes 1 idea guardada.")).toBeVisible();
  await expect(card.getByText("¿Ya quedó todo?")).toHaveCount(0);
  await page.reload();
  await expect(card.getByText("Tienes 1 idea guardada.")).toBeVisible();
  await expect(card.getByText("Empiezas con")).toHaveCount(0);

  // "Después" keeps the other one for Saturday.
  await card.getByRole("button", { name: "Ver mis ideas, una a la vez" }).click();
  await card.getByRole("button", { name: "Empezar con esta" }).click();
  await card.getByRole("button", { name: /^Dejar para después: / }).click();
  await expect(card.getByText("Guardada. Vuelve el sábado.")).toBeVisible();
  await expect(card.getByText("Tienes 1 idea guardada.")).toBeVisible();
});

test("I8: fog mode brings the day card down to the minimum, and stays on", async ({ page }) => {
  await page.goto("/es/demo");
  const fog = page.getByRole("switch", { name: "Modo niebla" });
  await expect(fog).toHaveAttribute("aria-checked", "false");
  const save = page.getByRole("button", { name: "Guardar", exact: true });
  const bottom = async () => {
    const box = await save.boundingBox();
    return box!.y + box!.height + (await page.evaluate(() => window.scrollY));
  };
  const before = await bottom();
  await fog.click();
  await expect(fog).toHaveAttribute("aria-checked", "true");
  // The companion says one quiet sentence, once a day, with no question.
  const hello = page.getByText("Hoy, lo mínimo está bien.");
  await expect(hello).toBeVisible();
  // It's seen on opening, and doesn't push "Save" down.
  expect(Math.abs((await bottom()) - before)).toBeLessThanOrEqual(2);
  const today = page.getByRole("region", { name: "Hoy, lo mínimo:" });
  await expect(today).toBeVisible();
  expect(await today.getByRole("listitem").count()).toBeLessThanOrEqual(2);
  // The screen shrinks: no proposal of what kooki learned, and an idea isn't offered for review.
  await expect(page.getByRole("region", { name: "Algo que noté" })).toBeHidden();
  await page.route("**/api/demo/**", (route) => route.abort());
  await page.getByRole("textbox", { name: "¿Qué traes en la cabeza?" }).fill("idea: pintar la puerta de azul");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByText("Guardé tu idea en el estacionamiento.", { exact: false })).toBeVisible();
  await expect(page.getByText("Ya lo tengo yo.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ver mis ideas, una a la vez" })).toBeHidden();
  await page.reload();
  await expect(page.getByRole("switch", { name: "Modo niebla" })).toHaveAttribute("aria-checked", "true");
  await expect(hello).toBeHidden();
  await page.getByRole("switch", { name: "Modo niebla" }).click();
  await expect(page.getByRole("region", { name: "Hoy", exact: true })).toBeVisible();
});

test("E1–E2: kooki proposes what it learned, shows why, and nothing changes without a yes", async ({ page }) => {
  await page.goto("/es/demo");
  const card = page.getByRole("region", { name: "Algo que noté" });
  await expect(card.getByText(/¿Los hago de 3 minutos\?$/)).toBeVisible();
  await card.getByRole("button", { name: "¿Por qué?", exact: true }).click();
  await expect(card.getByText("Pediste pasos más pequeños 6 veces; 4 veces te quedaste en el primero.")).toBeVisible();

  const learned = page.getByRole("region", { name: "Lo que aprendí de ti" });
  await expect(learned.getByText("Te lo propongo: no cambia nada hasta que digas que sí.")).toBeVisible();
  await card.getByRole("button", { name: "Sí", exact: true }).click();
  await expect(page.getByText("Listo. Lo puedes cambiar cuando quieras en Mi memoria.")).toBeVisible();
  await expect(learned.getByText("Pasos de 3 minutos cuando pides algo más pequeño.")).toBeVisible();
  await expect(learned.getByText("Lo estoy usando.")).toHaveCount(2);

  // Forgetting drops the value and its evidence.
  await learned.getByRole("button", { name: "Olvidar: Qué preguntas te sirven más" }).click();
  await expect(learned.getByText("Listo, lo olvidé.")).toBeVisible();
  await expect(learned.getByText("Lo olvidé y no lo uso.")).toBeVisible();
  await expect(learned.getByText(/^Respondiste \d+ de 9 preguntas/)).toHaveCount(0);

  // Answered: the card doesn't come back.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Lo que aprendí de ti" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Algo que noté" })).toHaveCount(0);
});
