import { expect, test, type Page } from "@playwright/test";
import { logIn, newAccount, removeAccount, start, type Account } from "./account";

// Diego's phone (a mid-range Android). USER-FLOWS C on his side (he dictates between jobs and looks at
// what kooki kept) and §12: the shop has no signal, his session ends, and nothing he said is lost. e2e
// has no model, so a capture that arrives lands in his parked ideas.
const BACKEND = "http://localhost:3001/**";
const PARKED = "Lo guardé en tus ideas estacionadas. Lo ordenamos después, sin prisa.";
const KEPT_HERE = "Ahora no hay conexión. Lo guardé en este teléfono.";
const SENT = "Listo: la captura que esperaba en este teléfono ya está en tu memoria.";

let diego: Account | undefined;

test.beforeEach(async ({ page }) => {
  test.setTimeout(90_000);
  diego = await newAccount("diego");
  await start(page, diego, { display_name: "Diego", focus: ["groceries", "ideas"] });
});

test.afterEach(() => removeAccount(diego));

const box = (page: Page) => page.getByRole("textbox", { name: "¿Qué traes en la cabeza?" });
const save = (page: Page) => page.getByRole("button", { name: "Guardar", exact: true });

async function expectIdea(page: Page, text: string) {
  await page.goto("/es/app/memory");
  await expect(page.getByText(text, { exact: true })).toBeVisible();
}

test("C: Diego writes what he ran out of, and sees it in Mi memoria with its JSON", async ({ page }) => {
  const text = "se acabó el café y la leche, y se me ocurrió vender kits de afinación";
  await box(page).fill(text);
  await save(page).click();
  await expect(page.getByText(PARKED)).toBeVisible();
  await page.getByRole("link", { name: "Mi memoria" }).click();
  const ideas = page.locator("section", { has: page.getByRole("heading", { name: "Ideas estacionadas" }) });
  await expect(ideas.getByText(text, { exact: true })).toBeVisible();
  await ideas.getByText("Ver JSON").click();
  await expect(ideas.locator("pre")).toContainText('"review_on"');
});

// A browser that hears two phrases when told to stop; or one that won't give the microphone.
const fakeMicrophone = (denied: boolean) => `
  window.SpeechRecognition = class {
    start() {
      window.heardIn = this.lang;
      if (${denied}) setTimeout(() => { this.onerror({ error: "not-allowed" }); this.onend(); }, 0);
      else setTimeout(() => this.onresult({ results: [[{ transcript: "comprar" }]] }), 0);
    }
    stop() {
      this.onresult({ results: [[{ transcript: "comprar bujías" }], [{ transcript: " y aceite" }]] });
      this.onend();
    }
    abort() {}
  };`;

test("C1: dictation lands in the box after what was there, and waits for Save", async ({ page }) => {
  await page.addInitScript(fakeMicrophone(false));
  await page.reload();
  await box(page).fill("Mañana:");
  await page.getByRole("button", { name: "Dictar" }).click();
  await expect(page.getByText("kooki nunca recibe el audio.", { exact: false })).toBeVisible();
  await expect(box(page)).toHaveValue("Mañana: comprar");
  await page.getByRole("button", { name: "Detener" }).click();
  await expect(box(page)).toHaveValue("Mañana: comprar bujías y aceite");

  const turn = page.waitForRequest("**/api/turn");
  await save(page).click();
  expect((await turn).postDataJSON()).toEqual({ text: "Mañana: comprar bujías y aceite", voice: true, account: expect.any(String) });
  await expect(page.getByText(PARKED)).toBeVisible();
});

test("C1: dictation listens in the language of the screen, and says which", async ({ page }) => {
  await page.addInitScript(fakeMicrophone(false));
  await page.reload();
  await page.getByRole("button", { name: "Dictar" }).click();
  await expect(page.getByText("Te escucho en español…", { exact: false })).toBeVisible();
  expect(await page.evaluate("window.heardIn")).toMatch(/^es-/);
  // By keyboard: the dev server's own badge covers this corner of the phone.
  await page.getByRole("link", { name: "English" }).press("Enter");
  await expect(page).toHaveURL(/\/en\/app$/);
  await page.getByRole("button", { name: "Dictate" }).click();
  await expect(page.getByText("Listening in English…", { exact: false })).toBeVisible();
  expect(await page.evaluate("window.heardIn")).toMatch(/^en-/);
});

test("§12: without permission for the microphone, the keyboard is right there", async ({ page }) => {
  await page.addInitScript(fakeMicrophone(true));
  await page.reload();
  await page.getByRole("button", { name: "Dictar" }).click();
  await expect(page.getByText("Aquí no puedo usar el micrófono. Puedes escribirlo.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Dictar" })).toBeVisible();
  await box(page).fill("bujías");
  await expect(box(page)).toHaveValue("bujías");
});

test("§12: without a connection the capture waits on the phone, and goes out when it's back", async ({ page }) => {
  await page.route("**/api/turn", (route) => route.abort());
  await box(page).fill("Pedir balatas para el martes");
  await save(page).click();
  await expect(page.getByText(KEPT_HERE)).toBeVisible();
  await expect(page.getByText("Hay 1 captura en espera en este teléfono.", { exact: false })).toBeVisible();
  await expect(box(page)).toHaveValue("");

  await page.unroute("**/api/turn");
  const turn = page.waitForRequest("**/api/turn");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  expect((await turn).postDataJSON()).toEqual({ text: "Pedir balatas para el martes", captured_at: expect.any(String), account: expect.any(String) });
  await expect(page.getByText(SENT)).toBeVisible();
  await expectIdea(page, "Pedir balatas para el martes");
});

test("§12: opened without a connection, the box still works; logging out asks before dropping what waits", async ({ page }) => {
  await page.route(BACKEND, (route) => route.abort());
  await page.route("**/api/**", (route) => route.abort());
  await page.reload();
  await expect(page.getByText("Ahora no alcanzo tu memoria.", { exact: false })).toBeVisible();
  await box(page).fill("Llamar al proveedor");
  await save(page).click();
  await expect(page.getByText(KEPT_HERE)).toBeVisible();

  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page.getByText("Hay capturas en este teléfono que todavía no se envían.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Quedarme" }).click();

  // What he's writing when the connection comes back stays in the box.
  await box(page).fill("y la factura");
  await page.unroute(BACKEND);
  await page.unroute("**/api/**");
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByText("Hola, Diego. Tu memoria empieza aquí.")).toBeVisible();
  await expect(page.getByText(SENT)).toBeVisible();
  await expect(box(page)).toHaveValue("y la factura");
  await expectIdea(page, "Llamar al proveedor");
});

test("§12: logging out takes what was waiting off the phone", async ({ page }) => {
  await page.route("**/api/turn", (route) => route.abort());
  await box(page).fill("Algo privado");
  await save(page).click();
  await expect(page.getByText(KEPT_HERE)).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toContain("Algo privado");
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await page.getByRole("button", { name: "Cerrar sesión y borrarlas" }).click();
  await expect(page).toHaveURL(/\/es$/);
  const left = await page.evaluate(() => Object.keys(localStorage));
  expect(left.filter((key) => key.startsWith("kooki.outbox") || key === "kooki.account")).toEqual([]);
});

test("§12: a session that ended sends him to log in, and the capture goes out after", async ({ page }) => {
  await page.route("**/api/turn", (route) => route.fulfill({ status: 401, json: { error: "signed_out" } }), { times: 1 });
  await box(page).fill("Afinación del Tsuru el jueves");
  await save(page).click();
  await expect(page).toHaveURL(/\/es\/login$/);
  await logIn(page, diego!);
  await expect(page.getByText(SENT)).toBeVisible();
  await expectIdea(page, "Afinación del Tsuru el jueves");
});

test("§12: with two accounts in two tabs, what one wrote never lands in the other's memory", async ({ page }) => {
  const other = await newAccount("diego-other");
  try {
    // Diego's tab stays open while someone else logs in from another one.
    const second = await page.context().newPage();
    await start(second, other, { display_name: "Otra", focus: ["work"] });
    await box(page).fill("Secreto de Diego");
    const answer = page.waitForResponse("**/api/turn");
    await save(page).click();
    expect((await answer).status()).toBe(409);
    await expect(page).toHaveURL(/\/es\/login$/);
    // Opening kooki as the other person sends nothing of his, and takes it off the phone.
    await second.reload();
    await expect(second.getByText("Hola, Otra. Tu memoria empieza aquí.")).toBeVisible();
    expect(await second.evaluate(() => JSON.stringify(localStorage))).not.toContain("Secreto de Diego");
    await second.goto("/es/app/memory");
    await expect(second.getByRole("heading", { name: "Tu perfil" })).toBeVisible();
    await expect(second.getByText("Secreto de Diego")).toHaveCount(0);
  } finally {
    await removeAccount(other);
  }
});

test("§12: without a connection, someone who isn't in goes to log in as always", async ({ page }) => {
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/es$/);
  await page.route(BACKEND, (route) => route.abort());
  await page.goto("/es/app");
  await expect(page).toHaveURL(/\/es\/login$/);
});

// The browser's own install dialog can't open in a test: this stands in for its offer and the answer.
const offerInstall = (page: Page, outcome: "accepted" | "dismissed") =>
  page.evaluate((answer) => {
    window.dispatchEvent(Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: async () => undefined, userChoice: Promise.resolve({ outcome: answer }) }));
  }, outcome);

test("E5: Diego installs kooki from the card; 'Not now' keeps it away but Settings still has it", async ({ page }) => {
  const card = page.getByRole("region", { name: "kooki en tu pantalla de inicio" });
  const install = page.getByRole("button", { name: "Instalar kooki" });
  const reply = { text: "Anotado el aceite.", hint: null, question: null, next_action: null };
  await page.route("**/api/turn", (route) => route.fulfill({ json: { mode: "ai", reply, unsaved: 0, archived: 0, deadlines: [], free_minutes: 0 } }));
  await box(page).fill("comprar aceite");
  await offerInstall(page, "dismissed");
  await expect(card).toBeHidden();
  await save(page).click();
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Ahora no" }).click();
  await expect(card).toBeHidden();

  await page.goto("/es/app/settings");
  await expect(page.getByText("Abre el menú de tu navegador", { exact: false })).toBeVisible();
  await offerInstall(page, "accepted");
  await install.click();
  await expect(page.getByText("Listo. En unos segundos encuentras kooki entre tus apps.")).toBeFocused();
  await expect(install).toBeHidden();
});

test("D: Diego reviews his parked ideas one at a time: one for Saturday, one to Archived", async ({ page }) => {
  const first = "un canal de videos de afinación";
  const second = "vender kits de frenos";
  for (const text of [first, second]) {
    await box(page).fill(text);
    await save(page).click();
    await expect(page.getByText(PARKED)).toBeVisible();
  }
  // A turn the model filed as an idea (e2e has no model).
  const reply = { text: "Guardé tu idea.", hint: null, question: null, next_action: null };
  await page.route("**/api/turn", (route) =>
    route.fulfill({ json: { mode: "ai", reply, saved: ["parking_lot"], unsaved: 0, archived: 0, deadlines: [], free_minutes: 0 } }),
  );
  await box(page).fill("otra idea");
  await save(page).click();
  await page.getByRole("button", { name: "Revisar mis ideas, una por una" }).click();
  // The newest first: what he just parked.
  await expect(page.getByRole("heading", { name: "Una idea a la vez (1 de 2)" })).toBeVisible();
  await expect(page.getByText(second, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Después" }).click();
  await expect(page.getByRole("heading", { name: "Una idea a la vez (2 de 2)" })).toBeVisible();
  await expect(page.getByText(first, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ya no" }).click();
  await expect(page.getByText("Listo, repasaste tus ideas. La que dejaste para después vuelve el sábado.")).toBeFocused();

  await page.goto("/es/app/memory");
  await expect(page.getByText("Archivado (1)")).toBeVisible();
  const ideas = page.locator("section", { has: page.getByRole("heading", { name: "Ideas estacionadas" }) });
  await expect(ideas.getByText(second, { exact: true })).toBeVisible();
  await expect(ideas.getByText(first, { exact: true })).toBeHidden();
});
