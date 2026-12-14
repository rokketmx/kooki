import { randomUUID } from "node:crypto";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { expect, type Page } from "@playwright/test";
import { PRIVACY_VERSION } from "../lib/memory/profile";

// A throwaway account on the local stack, for the specs that start after onboarding.
const admin = createServerAdmin({ baseUrl: "http://localhost:3001/auth" });

export type Account = { email: string; password: string };

export async function newAccount(name: string): Promise<Account> {
  const account = { email: `e2e-${name}-${randomUUID()}@kooki.invalid`, password: `e2e-${name}-password` };
  await admin.createUser({ ...account, name: "kooki" });
  return account;
}

export async function accountId({ email }: Account): Promise<string | undefined> {
  const { data } = await admin.listUsers({ search: { field: "email", value: email } });
  return data?.users.find((u) => u.email === email)?.id;
}

export async function removeAccount(account: Account | undefined): Promise<void> {
  const userId = account && (await accountId(account));
  if (userId) await admin.deleteUser({ userId });
}

export async function logIn(page: Page, { email, password }: Account): Promise<void> {
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
}

// Logged in, with both consents, on the main screen in Spanish.
export async function start(page: Page, account: Account, profile: { display_name: string; focus: string[] }): Promise<void> {
  await page.goto("/es/login");
  await logIn(page, account);
  await expect(page).toHaveURL(/\/es\/app\/onboarding$/);
  const onboarded = await page.request.post("/api/onboarding", {
    data: {
      ...profile,
      adult_confirmed: true,
      day_start_hour: 8,
      overwhelm: null,
      sensitive_consent: true,
      privacy_version: PRIVACY_VERSION,
      tz: "America/Mexico_City",
      locale: "es",
    },
  });
  expect(onboarded.status()).toBe(200);
  await page.goto("/es/app");
  await expect(page.getByText(`Hola, ${profile.display_name}. Tu memoria empieza aquí.`)).toBeVisible();
}
