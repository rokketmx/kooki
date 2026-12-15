import { randomUUID } from "node:crypto";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { expect, test } from "@playwright/test";
import { PRIVACY_VERSION } from "../lib/memory/profile";
import { outdateConsent } from "../tests/local-sql";
import { accountId, logIn, newAccount, removeAccount, start, type Account } from "./account";

// Lucía's phone (iPhone SE).
const admin = createServerAdmin({ baseUrl: "http://localhost:3001/auth" });
const email = `e2e-lucia-${randomUUID()}@kooki.invalid`;
const password = "e2e-lucia-password";
let renewing: Account | undefined;

test.afterAll(async () => {
  const { data } = await admin.listUsers({ search: { field: "email", value: email } });
  const user = data?.users.find((u) => u.email === email);
  if (user) await admin.deleteUser({ userId: user.id });
  await removeAccount(renewing);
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
  // The other language opens on the same card, with what was chosen.
  await page.getByRole("link", { name: "English" }).click();
  await expect(page.getByRole("button", { name: "Kids and school" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "Español" }).click();
  await expect(page.getByRole("button", { name: "Casa y quehaceres" })).toHaveAttribute("aria-pressed", "true");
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
  await expect(page.getByRole("heading", { name: "Suelta un pensamiento desordenado. Recibe una sola acción siguiente." })).toBeVisible();

  await page.getByRole("link", { name: "Iniciar sesión" }).click();
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page.getByText("Hola, Lucía. Tu memoria empieza aquí.")).toBeVisible();
});

test("B6: when the privacy notice changes, she only sees the consent card and keeps her answers", async ({ page }) => {
  renewing = await newAccount("lucia-renews");
  await start(page, renewing, { display_name: "Lucía", focus: ["kids_school", "home"] });
  const exported = async () => (await page.request.get("/api/export")).json();
  const profileOf = (data: { memory: { doc: string }[] }) => data.memory.find(({ doc }) => doc === "profile_rules");
  const before = await exported();
  outdateConsent((await accountId(renewing))!);

  await page.goto("/es/app");
  await expect(page).toHaveURL(/\/es\/app\/onboarding$/);
  await expect(page.getByRole("heading", { name: "Cambió el aviso de privacidad" })).toBeFocused();
  await expect(page.getByText(/^Paso/)).toHaveCount(0);
  const consent = page.getByLabel("Acepto que kooki guarde lo que capturo, incluidas comidas y fotos");
  await expect(consent).not.toBeChecked();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText(/Marca la casilla para continuar/)).toBeVisible();
  await consent.check();

  // A newer notice came out with the card open: it loads again, unticked, and nothing was recorded.
  await page.route("**/api/onboarding", (route) => route.fulfill({ status: 409, json: { error: "notice_changed" } }), { times: 1 });
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(consent).not.toBeChecked();
  await consent.check();
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(page).toHaveURL(/\/es\/app$/);
  await expect(page.getByText("Hola, Lucía. Tu memoria empieza aquí.")).toBeVisible();
  const after = await exported();
  expect(profileOf(before)).toBeDefined();
  expect(profileOf(after)).toEqual(profileOf(before));
  // 18+ keeps the moment she confirmed it; only the consent for the new notice is new.
  expect(after.consent.adult_confirmed_at).toBe(before.consent.adult_confirmed_at);
  expect(after.consent.privacy_version).toBe(before.consent.privacy_version);
  expect(after.consent.sensitive_consent_at).not.toBe(before.consent.sensitive_consent_at);

  // With the consent up to date there is nothing to answer here.
  await page.goto("/es/app/onboarding");
  await expect(page).toHaveURL(/\/es\/app$/);
});

test("B6: there is no consent to renew before onboarding", async ({ page }) => {
  const fresh = await newAccount("lucia-fresh");
  try {
    await page.goto("/es/login");
    await logIn(page, fresh);
    await expect(page.getByRole("heading", { name: "¿Cómo te llamo?" })).toBeVisible();
    const res = await page.request.patch("/api/onboarding", { data: { sensitive_consent: true, privacy_version: PRIVACY_VERSION } });
    expect(res.status()).toBe(409);
  } finally {
    await removeAccount(fresh);
  }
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
