import { randomUUID } from "node:crypto";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { expect, test } from "@playwright/test";
import { ageMemory } from "../tests/local-sql";

// Mariana (USER-FLOWS D6): she comes back after 4 days away. Nothing in red; the follow-up whose check
// came round long ago is already in Archived, and kooki asks to start with just one thing.
const BACKEND = "http://localhost:3001";
const admin = createServerAdmin({ baseUrl: `${BACKEND}/auth` });
const email = `e2e-mariana-d-${randomUUID()}@kooki.invalid`;
const password = "e2e-mariana-password";
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
const OLD = { id: randomUUID(), topic: "Cotización para Clínica Sol", contact: "Clínica Sol", status: "waiting_reply", created_at: day(-9), next_check_at: day(-7) };
const RECENT = { id: randomUUID(), topic: "Factura de noviembre", contact: null, status: "pending_send", created_at: day(-4), next_check_at: day(-2) };

async function findUser() {
  const { data } = await admin.listUsers({ search: { field: "email", value: email } });
  return data?.users.find((u) => u.email === email);
}

test.afterAll(async () => {
  const user = await findUser();
  if (user) await admin.deleteUser({ userId: user.id });
});

test("D6: after 4 days away, the old follow-up is in Archived and kooki asks for just one thing", async ({ page }) => {
  test.setTimeout(90_000);
  await admin.createUser({ email, password, name: "kooki" });

  await page.goto("/es/login");
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/es\/app\/onboarding$/);
  const onboarded = await page.request.post("/api/onboarding", {
    data: {
      display_name: "Mariana",
      adult_confirmed: true,
      focus: ["work"],
      day_start_hour: 8,
      overwhelm: "starting",
      sensitive_consent: true,
      tz: "America/Mexico_City",
      locale: "es",
    },
  });
  expect(onboarded.status()).toBe(200);

  const mariana = createClient(BACKEND, "hpk_v1.local");
  await mariana.auth.signIn.email({ email, password });
  const seeded = await mariana.from("memory_docs").insert({ doc: "followups", content: { items: [OLD, RECENT] } });
  expect(seeded.error).toBeNull();
  ageMemory((await findUser())!.id, 4);

  await page.goto("/es/app");
  await expect(page.getByRole("heading", { name: "¿Arrancamos hoy con una sola cosa?" })).toBeVisible();
  await expect(page.getByText("Guardé 1 seguimiento anterior en Archivado.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Sí, una cosa" }).click();
  await expect(page.getByRole("textbox", { name: "¿Qué traes en la cabeza?" })).toBeFocused();

  // Once per absence: she's back now.
  await page.reload();
  await expect(page.getByRole("textbox", { name: "¿Qué traes en la cabeza?" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "¿Arrancamos hoy con una sola cosa?" })).toHaveCount(0);

  // One tap brings it back.
  await page.getByRole("link", { name: "Mi memoria" }).click();
  await expect(page.getByText("Factura de noviembre", { exact: true })).toBeVisible();
  // Only in Archived (folded), not among her follow-ups.
  await expect(page.getByRole("button", { name: "Editar: Cotización para Clínica Sol" })).toHaveCount(0);
  await page.getByText("Archivado (1)").click();
  await page.getByRole("button", { name: "Recuperar: Cotización para Clínica Sol" }).click();
  await expect(page.getByText("Archivado (0)")).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar: Cotización para Clínica Sol" })).toBeVisible();
});
