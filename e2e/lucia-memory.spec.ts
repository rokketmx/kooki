import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { expect, test } from "@playwright/test";
import { PRIVACY_VERSION } from "../lib/memory/profile";

// Lucía's phone (iPhone SE). USER-FLOWS F: see, correct, delete, restore what the assistant archived,
// export, then delete the account.
const BACKEND = "http://localhost:3001";
const admin = createServerAdmin({ baseUrl: `${BACKEND}/auth` });
const email = `e2e-lucia-f-${randomUUID()}@kooki.invalid`;
const password = "e2e-lucia-password";
const IDEA = randomUUID();
const ARCHIVED = { id: randomUUID(), text: "Rifa de la kermés", created_at: "2026-12-07T20:00:00-06:00", review_on: "2026-12-11" };

async function findUser() {
  const { data } = await admin.listUsers({ search: { field: "email", value: email } });
  return data?.users.find((u) => u.email === email);
}

test.afterAll(async () => {
  const user = await findUser();
  if (user) await admin.deleteUser({ userId: user.id });
});

test("F: Lucía corrects and deletes what kooki remembers, restores an archived idea, exports it and deletes her account", async ({ page }) => {
  // The whole flow F in one test: longer than the default 30 s when other files run alongside it.
  test.setTimeout(90_000);
  await admin.createUser({ email, password, name: "kooki" });

  await page.goto("/es/login");
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/es\/app\/onboarding$/);

  // Onboarding is covered by lucia.spec.ts; here it's done in one call with her session.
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

  // An idea kooki will park for her in H2, written as her through the Data API (row level security).
  const lucia = createClient(BACKEND, "hpk_v1.local");
  await lucia.auth.signIn.email({ email, password });
  const seeded = await lucia.from("memory_docs").insert({
    doc: "parking_lot",
    content: { ideas: [{ id: IDEA, text: "Club de tareas", created_at: "2026-12-08T09:10:00-06:00", review_on: "2026-12-12" }] },
  });
  expect(seeded.error).toBeNull();
  // An idea the assistant archived in an earlier turn (soft delete).
  const archived = await lucia.from("archive_docs").insert({ doc: "parking_lot", place: "ideas", item: ARCHIVED });
  expect(archived.error).toBeNull();

  await page.goto("/es/app");
  await page.getByRole("link", { name: "Mi memoria" }).click();
  await expect(page.getByRole("heading", { name: "Mi memoria" })).toBeVisible();
  await expect(page.getByText("Te llamo Lucía.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ideas estacionadas" })).toBeVisible();

  // Correct the idea.
  await page.getByRole("button", { name: "Editar: Club de tareas" }).click();
  // Exact: "Ideas estacionadas" labels the section too.
  await page.getByRole("textbox", { name: "Idea", exact: true }).fill("Club de tareas los martes");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Club de tareas los martes", { exact: true })).toBeVisible();

  // Delete it: a second tap confirms.
  await page.getByRole("button", { name: "Borrar: Club de tareas los martes" }).click();
  await expect(page.getByText("¿Borrar «Club de tareas los martes»?")).toBeVisible();
  await page.getByRole("button", { name: "Sí, borrar: Club de tareas los martes" }).click();
  await expect(page.getByText("Aquí aparecerá lo que kooki recuerde de tus capturas.")).toBeVisible();
  await expect(page.getByText("Club de tareas los martes", { exact: true })).toHaveCount(0);

  // Restore what the assistant archived: it goes back to her parked ideas.
  await page.getByText("Archivado (1)").click();
  await expect(page.getByText(/^Estaba en Ideas estacionadas · se archivó el \d+ de \p{L}+$/u)).toBeVisible();
  await page.getByRole("button", { name: "Recuperar: Rifa de la kermés" }).click();
  await expect(page.getByText("Listo: «Rifa de la kermés» volvió a Ideas estacionadas.")).toBeVisible();
  await expect(page.getByText("Archivado (0)")).toBeVisible();
  await expect(page.getByRole("button", { name: "Borrar: Rifa de la kermés" })).toBeVisible();

  // Export: a JSON file with her documents, her archive and her consent record.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exportar (JSON)" }).click(),
  ]);
  await expect(page.getByText("Listo: tu memoria se descargó.")).toBeVisible();
  const exported = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(exported.consent.privacy_version).toBeTruthy();
  // learned is worked out when kooki opens (still empty for a new account): it's hers, so it's exported.
  expect(exported.memory.map((row: { doc: string }) => row.doc).sort()).toEqual(["learned", "parking_lot", "profile_rules"]);
  expect(exported.memory.find((row: { doc: string }) => row.doc === "parking_lot").content).toEqual({ ideas: [ARCHIVED] });
  expect(exported.archive).toEqual([]);

  // Settings: change her name.
  await page.getByRole("link", { name: "Cambiar en Ajustes" }).click();
  await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();
  await page.getByLabel("Nombre o apodo").fill("Lu");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Listo, guardado.")).toBeVisible();
  await page.getByRole("link", { name: "Volver a inicio" }).click();
  await expect(page.getByText("Hola, Lu. Tu memoria empieza aquí.")).toBeVisible();

  // Delete the account: it asks for the word first.
  await page.getByRole("link", { name: "Ajustes" }).click();
  await page.getByRole("button", { name: "Quiero borrar mi cuenta" }).click();
  await page.getByRole("button", { name: "Borrar mi cuenta y todo" }).click();
  await expect(page.getByText("Escribe BORRAR para confirmar.")).toBeVisible();
  expect(await findUser()).toBeDefined();
  await page.getByLabel("Escribe BORRAR para confirmar").fill("borrar");
  await page.getByRole("button", { name: "Borrar mi cuenta y todo" }).click();
  await expect(page).toHaveURL(/\/es$/);
  expect(await findUser()).toBeUndefined();
});

test("F: export and account deletion refuse a request without a session", async ({ request }) => {
  expect((await request.get("/api/export")).status()).toBe(401);
  expect((await request.delete("/api/account", { data: { confirm: "delete-my-account" } })).status()).toBe(401);
});
