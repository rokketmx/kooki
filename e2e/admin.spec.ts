import { randomUUID } from "node:crypto";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { expect, test, type Page } from "@playwright/test";
import { grantAdmin } from "../tests/local-sql";

// USER-FLOWS H: Jaime, on a laptop, sees aggregates and manages one account.
const BACKEND = "http://localhost:3001";
const auth = createServerAdmin({ baseUrl: `${BACKEND}/auth` });
const password = "e2e-admin-password";
const adminEmail = `e2e-admin-${randomUUID()}@kooki.invalid`;
const targetEmail = `e2e-target-${randomUUID()}@kooki.invalid`;

async function userId(email: string): Promise<string | undefined> {
  const { data } = await auth.listUsers({ search: { field: "email", value: email } });
  return data?.users.find((u) => u.email === email)?.id;
}

async function canSignIn(email: string): Promise<boolean> {
  const { error } = await createClient(BACKEND, "hpk_v1.local").auth.signIn.email({ email, password });
  return !error;
}

async function logIn(page: Page, email: string) {
  await page.goto("/es/login");
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/es\/app/);
}

test.beforeAll(async () => {
  for (const email of [adminEmail, targetEmail]) await auth.createUser({ email, password, name: "kooki" });
  grantAdmin((await userId(adminEmail))!);
});

test.afterAll(async () => {
  for (const email of [adminEmail, targetEmail]) {
    const id = await userId(email);
    if (id) await auth.deleteUser({ userId: id });
  }
});

test("H: the admin sees counts, blocks, unblocks and deletes an account", async ({ page }) => {
  test.setTimeout(90_000);
  await logIn(page, adminEmail);
  await page.goto("/es/admin");
  await expect(page.getByRole("heading", { name: "Números" })).toBeVisible();
  await expect(page.getByText("Cuentas en total")).toBeVisible();
  await expect(page.getByText("Con onboarding")).toBeVisible();
  // Today's usage, each count next to its cap from app_settings.
  await expect(page.getByRole("heading", { name: "Hoy (UTC)" })).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: /^\d+ de 400$/ })).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: /^\d+ de 500$/ })).toBeVisible();
  await expect(page.getByText("Fotos guardadas ahora (se borran a los 30 días)")).toBeVisible();

  await page.getByLabel("Correo de la cuenta").fill(targetEmail);
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByText("Estado: activa")).toBeVisible();

  await page.getByRole("button", { name: "Bloquear" }).click();
  await expect(page.getByText("Cuenta bloqueada. Su sesión se cerró.")).toBeVisible();
  await expect(page.getByText("Estado: bloqueada")).toBeVisible();
  expect(await canSignIn(targetEmail)).toBe(false);

  await page.getByRole("button", { name: "Desbloquear" }).click();
  await expect(page.getByText("Cuenta desbloqueada.")).toBeVisible();
  expect(await canSignIn(targetEmail)).toBe(true);

  await page.getByRole("button", { name: "Borrar esta cuenta" }).click();
  await page.getByLabel("Escribe el correo otra vez para borrarla").fill(targetEmail);
  await page.getByRole("button", { name: "Borrar la cuenta y todo su contenido" }).click();
  await expect(page.getByText("Cuenta borrada.")).toBeVisible();
  expect(await userId(targetEmail)).toBeUndefined();

  // Its own account is out of reach from here.
  await page.getByLabel("Correo de la cuenta").fill(adminEmail);
  await page.getByRole("button", { name: "Buscar" }).click();
  await page.getByRole("button", { name: "Bloquear" }).click();
  await expect(page.getByText("No puedes hacerle eso a tu propia cuenta desde aquí.")).toBeVisible();
});

test("H: someone who isn't an admin sees a neutral notice and can't call the route", async ({ page }) => {
  const email = `e2e-noadmin-${randomUUID()}@kooki.invalid`;
  await auth.createUser({ email, password, name: "kooki" });
  try {
    await logIn(page, email);
    await page.goto("/es/admin");
    await expect(page.getByText("Esta página no está disponible para tu cuenta.")).toBeVisible();
    const response = await page.request.post("/api/admin/users", { data: { email: adminEmail, action: "find" } });
    expect(response.status()).toBe(403);
  } finally {
    const id = await userId(email);
    if (id) await auth.deleteUser({ userId: id });
  }
});
