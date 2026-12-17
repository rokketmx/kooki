import { randomUUID } from "node:crypto";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { expect, test } from "@playwright/test";
import { PRIVACY_VERSION } from "../lib/memory/profile";
import { ageMemory } from "../tests/local-sql";
import { newAccount, removeAccount, start, type Account } from "./account";

// Mariana (USER-FLOWS D6): she comes back after 4 days away. Nothing in red; the follow-up whose check
// came round long ago is already in Archived, and kooki asks to start with just one thing.
const BACKEND = "http://localhost:3001";
const admin = createServerAdmin({ baseUrl: `${BACKEND}/auth` });
const email = `e2e-mariana-d-${randomUUID()}@kooki.invalid`;
const password = "e2e-mariana-password";
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
const OLD = { id: randomUUID(), topic: "Cotización para Clínica Sol", contact: "Clínica Sol", status: "waiting_reply", created_at: day(-9), next_check_at: day(-7) };
const RECENT = { id: randomUUID(), topic: "Factura de noviembre", contact: null, status: "pending_send", created_at: day(-4), next_check_at: day(-2) };

let other: Account | undefined;
let closer: Account | undefined;

async function findUser() {
  const { data } = await admin.listUsers({ search: { field: "email", value: email } });
  return data?.users.find((u) => u.email === email);
}

test.afterAll(async () => {
  const user = await findUser();
  if (user) await admin.deleteUser({ userId: user.id });
  await removeAccount(other);
  await removeAccount(closer);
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
      privacy_version: PRIVACY_VERSION,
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

test("F3: calories are off until Mariana turns them on in Settings, and then they say they're an estimate", async ({ page }) => {
  test.setTimeout(90_000);
  other = await newAccount("mariana-f");
  await start(page, other, { display_name: "Mariana", focus: ["meals"] });
  const mariana = createClient(BACKEND, "hpk_v1.local");
  await mariana.auth.signIn.email(other);
  const meal = { id: randomUUID(), time: "14:00", label: "Torta de milanesa", source: "text", kcal_est: 640 };
  const seeded = await mariana.from("memory_docs").insert({ doc: "nutrition_log", content: { days: { [day(0).slice(0, 10)]: { meals: [meal] } } } });
  expect(seeded.error).toBeNull();

  await page.goto("/es/app/memory");
  await expect(page.getByText("Torta de milanesa", { exact: true })).toBeVisible();
  await expect(page.getByText("Unas 640 kcal (estimación)")).toHaveCount(0);

  await page.goto("/es/app/settings");
  const calories = page.getByRole("switch", { name: "Mostrar calorías aproximadas" });
  await expect(calories).toHaveAttribute("aria-checked", "false");
  await calories.click();
  await expect(calories).toHaveAttribute("aria-checked", "true");
  await page.goto("/es/app/memory");
  await expect(page.getByText("Unas 640 kcal (estimación)")).toBeVisible();
});

test("I3b: Mariana closes a follow-up from the Ahora card in one tap, and it stays closed", async ({ page }) => {
  test.setTimeout(90_000);
  closer = await newAccount("mariana-i3b");
  await start(page, closer, { display_name: "Mariana", focus: ["work"] });
  const mariana = createClient(BACKEND, "hpk_v1.local");
  await mariana.auth.signIn.email(closer);
  const quote = { id: randomUUID(), topic: "cotizaciones pendientes", contact: null, status: "pending_send", created_at: day(-2), next_check_at: day(-1) };
  const invoice = { id: randomUUID(), topic: "Factura de noviembre", contact: "Carlos", status: "waiting_reply", created_at: day(-3), next_check_at: day(-1) };
  const seeded = await mariana.from("memory_docs").insert({ doc: "followups", content: { items: [quote, invoice] } });
  expect(seeded.error).toBeNull();

  await page.goto("/es/app");
  const card = page.getByRole("region", { name: "Ahora" });
  await card.getByRole("button", { name: "Ya lo hice: Avanza con: cotizaciones pendientes" }).click();
  await expect(card.getByText("Listo, lo quité de tus pendientes.")).toBeVisible();
  await card.getByRole("button", { name: "Dejar para mañana: Revisa si Carlos ya respondió: Factura de noviembre" }).click();
  await expect(card.getByText("Queda para mañana.")).toBeVisible();
  await expect(card.getByText("Nada pendiente por ahora.")).toBeVisible();

  // Stored as she left it: the quote done, the invoice back tomorrow at the hour she starts the day.
  await page.reload();
  await expect(page.getByRole("region", { name: "Ahora" })).toHaveCount(0);
  const { data } = await mariana.from("memory_docs").select("content").eq("doc", "followups").single();
  const items = (data!.content as { items: { id: string; status: string; done_at?: string; next_check_at: string }[] }).items;
  expect(items.find((item) => item.id === quote.id)).toMatchObject({ status: "done", done_at: expect.any(String) });
  const back = items.find((item) => item.id === invoice.id)!;
  expect(back.status).toBe("waiting_reply");
  expect(new Date(back.next_check_at).getTime()).toBeGreaterThan(Date.now());

  // Only her own items, only these two actions.
  const wrong = await page.request.post(`/api/memory/followups/${quote.id}`, { data: { action: "delete" } });
  expect(wrong.status()).toBe(400);
  const unknown = await page.request.post(`/api/memory/followups/${randomUUID()}`, { data: { action: "done" } });
  expect(unknown.status()).toBe(404);
  const anonymous = await page.context().request.fetch(`/api/memory/followups/${quote.id}`, {
    method: "POST",
    data: { action: "done" },
    headers: { cookie: "" },
  });
  expect(anonymous.status()).toBe(401);
});
