import { randomUUID } from "node:crypto";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { expect, test } from "@playwright/test";
import { PRIVACY_VERSION } from "../lib/memory/profile";

// Lucía's phone (iPhone SE). USER-FLOWS I5: she shares the school group's WhatsApp message to kooki.
// The share sheet opens /share; signed out, the text waits through the log-in and lands in the capture
// box, where one tap saves it. e2e has no model, so the capture is parked, nothing lost.
const admin = createServerAdmin({ baseUrl: "http://localhost:3001/auth" });
const email = `e2e-lucia-share-${randomUUID()}@kooki.invalid`;
const password = "e2e-lucia-password";
const MESSAGE = "Mañana es el festival, cuota $150 antes del martes";

test.afterAll(async () => {
  const { data } = await admin.listUsers({ search: { field: "email", value: email } });
  const user = data?.users.find((u) => u.email === email);
  if (user) await admin.deleteUser({ userId: user.id });
});

test("I5: a message shared from WhatsApp waits through the log-in and is saved with one tap", async ({ page }) => {
  test.setTimeout(90_000);
  await admin.createUser({ email, password, name: "kooki" });
  // The language she used last time.
  await page.addInitScript(() => localStorage.setItem("kooki.locale", "es"));

  await page.goto(`/share?text=${encodeURIComponent(MESSAGE)}`);
  await expect(page).toHaveURL(/\/es\/login$/);
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/es\/app\/onboarding$/);
  const onboarded = await page.request.post("/api/onboarding", {
    data: {
      display_name: "Lucía",
      adult_confirmed: true,
      focus: ["kids_school"],
      day_start_hour: 7,
      overwhelm: null,
      sensitive_consent: true,
      privacy_version: PRIVACY_VERSION,
      tz: "America/Mexico_City",
      locale: "es",
    },
  });
  expect(onboarded.status()).toBe(200);
  await page.goto("/es/app");

  const box = page.getByRole("textbox", { name: "¿Qué traes en la cabeza?" });
  await expect(box).toHaveValue(MESSAGE);
  await expect(box).toBeFocused();
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Lo guardé en tus ideas estacionadas. Lo ordenamos después, sin prisa.")).toBeVisible();
  await expect(box).toHaveValue("");

  // Taken once: opening kooki again leaves the box empty.
  await page.reload();
  await expect(box).toHaveValue("");

  // The installed app's capture shortcut: the box focused, on the first screen of an iPhone SE.
  await page.goto("/start?capture=1");
  await expect(page).toHaveURL(/\/es\/app$/);
  await expect(box).toBeFocused();
  expect(await box.evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(page.viewportSize()!.height);
});

test("the demo's capture box is on the first screen of an iPhone SE", async ({ page }) => {
  await page.goto("/es/demo");
  const box = page.getByRole("textbox", { name: "¿Qué traes en la cabeza?" });
  await expect(box).toBeVisible();
  expect(await box.evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(page.viewportSize()!.height);
});

test("A1: on an iPhone the landing says how to install kooki, step by step", async ({ page }) => {
  await page.goto("/es");
  const how = page.getByRole("button", { name: "Cómo instalar kooki" });
  await expect(how).toHaveAttribute("aria-expanded", "false");
  await how.click();
  await expect(page.getByText("Desliza y elige “Agregar a pantalla de inicio”.")).toBeVisible();
  await how.click();
  await expect(page.getByText("Desliza y elige “Agregar a pantalla de inicio”.")).toBeHidden();
});

test("kooki is installable: the manifest names its entry points, share target and icons", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({
    start_url: "/start",
    display: "standalone",
    share_target: { action: "/share", method: "GET", params: { text: "text" } },
    shortcuts: [{ url: "/start?capture=1" }],
  });
  for (const icon of manifest.icons) expect((await request.get(icon.src)).status()).toBe(200);
  expect((await request.get("/sw.js")).headers()["cache-control"]).toBe("no-cache");
});
