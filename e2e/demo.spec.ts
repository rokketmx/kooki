import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

// USER-FLOWS A2a and G: a judge tries the demo on a phone, with no account and the backend down.
test.beforeEach(async ({ page }) => {
  await page.route("http://localhost:3001/**", (route) => route.abort());
});

test("A2a: the demo of Alex works without the backend, keeps changes and starts over", async ({ page }) => {
  const backendCalls: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith("http://localhost:3001")) backendCalls.push(request.url());
  });

  await page.goto("/es");
  await page.getByRole("link", { name: "Probar la demo" }).click();
  await expect(page).toHaveURL(/\/es\/demo$/);
  await expect(page.getByRole("heading", { name: "La memoria de Alex" })).toBeVisible();
  await expect(page.getByText("Te llamo Alex.")).toBeVisible();
  for (const doc of ["Súper", "Seguimientos", "Agenda", "Familia", "Lo que aprendí de ti"]) {
    await expect(page.getByRole("heading", { name: doc, exact: true })).toBeVisible();
  }
  // The demo has no settings to go to.
  await expect(page.getByRole("link", { name: "Cambiar en Ajustes" })).toHaveCount(0);

  await page.getByRole("button", { name: "Editar: Café en grano" }).click();
  await page.getByRole("textbox", { name: "Nombre", exact: true }).fill("Café molido");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Café molido", { exact: true })).toBeVisible();

  const mole = "Probar la receta de mole de la abuela";
  await page.getByRole("button", { name: `Borrar: ${mole}` }).click();
  await page.getByRole("button", { name: `Sí, borrar: ${mole}` }).click();
  await expect(page.getByText(mole, { exact: true })).toHaveCount(0);

  // The changes stay in this browser.
  await page.reload();
  await expect(page.getByText("Café molido", { exact: true })).toBeVisible();
  await expect(page.getByText(mole, { exact: true })).toHaveCount(0);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exportar (JSON)" }).click(),
  ]);
  const exported = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(exported.demo).toBe(true);
  expect(exported.memory).toHaveLength(9);

  await page.getByRole("button", { name: "Empezar de nuevo" }).click();
  await expect(page.getByText("Listo: la demo volvió al inicio.")).toBeVisible();
  await expect(page.getByText("Café en grano", { exact: true })).toBeVisible();
  await expect(page.getByText(mole, { exact: true })).toBeVisible();

  expect(backendCalls).toEqual([]);
});

test("A2a: the demo speaks English too", async ({ page }) => {
  await page.goto("/en");
  await page.getByRole("link", { name: "Try the demo" }).click();
  await expect(page.getByRole("heading", { name: "Alex's memory" })).toBeVisible();
  await expect(page.getByText("Coffee beans", { exact: true })).toBeVisible();
});
