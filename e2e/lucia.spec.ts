import { randomUUID } from "node:crypto";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { expect, test } from "@playwright/test";

// USER-FLOWS A2b on Lucía's phone: create an account (Turnstile), log out, log back in.
const admin = createServerAdmin({ baseUrl: "http://localhost:3001/auth" });
const email = `e2e-lucia-${randomUUID()}@kooki.invalid`;
const password = "e2e-lucia-password";

test.afterAll(async () => {
  const { data } = await admin.listUsers({ search: { field: "email", value: email } });
  const user = data?.users.find((u) => u.email === email);
  if (user) await admin.deleteUser({ userId: user.id });
});

test("A2b: Lucía creates an account, logs out and logs back in", async ({ page }) => {
  await page.goto("/es");
  await page.getByRole("link", { name: "Crear cuenta" }).click();

  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  // One tap, even before Turnstile finishes: the form waits for the token and sends itself.
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  await expect(page).toHaveURL(/\/es\/app$/);
  await expect(page.getByText("Ya entraste. Tu memoria empieza aquí.")).toBeVisible();

  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/es$/);

  await page.getByRole("link", { name: "Iniciar sesión" }).click();
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page.getByText("Ya entraste. Tu memoria empieza aquí.")).toBeVisible();
});

// A forged token is refused with 403 in the unit tests: Cloudflare's test secret accepts any token.
test("A2b: a sign-up without a Turnstile token creates nothing", async ({ request }) => {
  const res = await request.post("/api/auth/sign-up", { data: { email, password } });
  expect(res.status()).toBe(400);
});
