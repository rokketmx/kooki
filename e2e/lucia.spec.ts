import { randomUUID } from "node:crypto";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { expect, test } from "@playwright/test";

// Lucía's phone (iPhone SE).
const admin = createServerAdmin({ baseUrl: "http://localhost:3001/auth" });
const email = `e2e-lucia-${randomUUID()}@kooki.invalid`;
const password = "e2e-lucia-password";

test.afterAll(async () => {
  const { data } = await admin.listUsers({ search: { field: "email", value: email } });
  const user = data?.users.find((u) => u.email === email);
  if (user) await admin.deleteUser({ userId: user.id });
});

// USER-FLOWS A2b + B: create an account (Turnstile), go through the six cards, come back without redoing them.
test("A2b + B: Lucía signs up, onboards in six cards and is greeted by name", async ({ page }) => {
  await page.goto("/es");
  await page.getByRole("link", { name: "Crear cuenta" }).click();

  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  // One tap, even before Turnstile finishes: the form waits for the token and sends itself.
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  // A new account has no consents yet, so /app sends it to onboarding.
  await expect(page).toHaveURL(/\/es\/app\/onboarding$/);
  await expect(page.getByRole("heading", { name: "¿Cómo te llamo?" })).toBeVisible();
  await page.getByLabel("Nombre o apodo").fill("Lucía");
  await page.getByRole("button", { name: "Siguiente" }).click();

  // B2 can't be skipped: no Skip button, and Next asks gently for the box.
  await expect(page.getByRole("heading", { name: "Una revisión rápida" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Saltar" })).toHaveCount(0);
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.getByText("Marca la casilla para seguir.")).toBeVisible();
  await page.getByLabel("Confirmo que tengo 18 años o más").check();
  await page.getByRole("button", { name: "Siguiente" }).click();

  await page.getByRole("button", { name: "Hijos y escuela" }).click();
  await page.getByRole("button", { name: "Casa y quehaceres" }).click();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.getByRole("button", { name: "7:00" }).click();
  await page.getByRole("button", { name: "Saltar" }).click();

  // B6: the box starts unticked and the notice is one tap away.
  await expect(page.getByRole("heading", { name: "Tu memoria, tus reglas" })).toBeVisible();
  const consent = page.getByLabel("Acepto que kooki guarde lo que capturo, incluidas comidas y fotos");
  await expect(consent).not.toBeChecked();
  await expect(page.getByRole("link", { name: /Aviso de privacidad/ })).toHaveAttribute("href", "/es/privacy");
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page.getByText(/Marca la casilla para empezar/)).toBeVisible();
  await consent.check();
  await page.getByRole("button", { name: "Empezar" }).click();

  await expect(page).toHaveURL(/\/es\/app$/);
  await expect(page.getByText("Hola, Lucía. Tu memoria empieza aquí.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Hola, Lucía. Tu memoria empieza aquí.")).toBeVisible();
  await expect(page).toHaveURL(/\/es\/app$/);

  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/es$/);
  // Let the home page settle after sign-out, so the next tap isn't lost to its refresh.
  await expect(page.getByText("Suelta un pensamiento desordenado. Recibe una sola acción siguiente.")).toBeVisible();

  await page.getByRole("link", { name: "Iniciar sesión" }).click();
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page.getByText("Hola, Lucía. Tu memoria empieza aquí.")).toBeVisible();
});

test("B: onboarding refuses a save without a session", async ({ request }) => {
  const res = await request.post("/api/onboarding", { data: { adult_confirmed: true, sensitive_consent: true } });
  expect(res.status()).toBe(401);
});

test("B6: the privacy notice is public in both languages", async ({ page }) => {
  await page.goto("/es/privacy");
  await expect(page.getByRole("heading", { name: "Aviso de privacidad" })).toBeVisible();
  await page.goto("/en/privacy");
  await expect(page.getByRole("heading", { name: "Privacy notice" })).toBeVisible();
});

// A forged token is refused with 403 in the unit tests: Cloudflare's test secret accepts any token.
test("A2b: a sign-up without a Turnstile token creates nothing", async ({ request }) => {
  const res = await request.post("/api/auth/sign-up", { data: { email, password } });
  expect(res.status()).toBe(400);
});
