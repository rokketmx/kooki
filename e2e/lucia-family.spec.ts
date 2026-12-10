import { expect, test } from "@playwright/test";

// USER-FLOWS I2, I3 and I6 on Lucía's phone (iPhone SE), played through the demo of Alex: e2e has no
// model, and the demo's scripted replies go through the same rules as an account's turn. The clock is
// fixed on a Wednesday at noon in Mexico City, so the week the clashes look at is always the same.
test.use({ timezoneId: "America/Mexico_City" });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-09T12:00:00-06:00"));
  await page.goto("/es/demo");
  await expect(page.getByRole("heading", { name: "La memoria de Alex" })).toBeVisible();
});

const agenda = (page: import("@playwright/test").Page) =>
  page.locator("section", { has: page.getByRole("heading", { name: "Agenda", exact: true }) });

async function capture(page: import("@playwright/test").Page, text: string) {
  await page.getByRole("textbox", { name: "¿Qué traes en la cabeza?" }).fill(text);
  await page.getByRole("button", { name: "Guardar", exact: true }).first().click();
}

test("I2 and I3: a weekly class waits for one tap, then counts; the Now Card says when to leave", async ({ page }) => {
  await capture(page, "Mateo tiene clase de inglés lunes y miércoles a las 4");

  await expect(page.getByText("Anoté la clase de inglés de Mateo, lunes y miércoles a las 16:00.", { exact: false })).toBeVisible();
  await expect(page.getByText("Clase de inglés (Mateo) · lunes y miércoles a las 16:00")).toBeVisible();
  await expect(page.getByText("Para Salida de la escuela a las 14:00, sal a las 13:40.")).toBeVisible();
  // Until it's confirmed, "Mi memoria" shows it as waiting.
  await expect(agenda(page).getByText("Espera tu OK: cuenta cada semana cuando lo confirmes.")).toBeVisible();

  await page.getByRole("button", { name: "Confirmar Clase de inglés" }).first().click();
  await expect(page.getByText("Listo: Clase de inglés ya cuenta cada semana.")).toBeVisible();
  await expect(agenda(page).getByText("Clase de inglés", { exact: true })).toBeVisible();
  await expect(agenda(page).getByText("Espera tu OK: cuenta cada semana cuando lo confirmes.")).toHaveCount(0);
});

test("I2: a weekly class that came out wrong goes away with one tap", async ({ page }) => {
  await capture(page, "Mateo tiene clase de inglés lunes y miércoles a las 4");
  await page.getByRole("button", { name: "Quitar Clase de inglés" }).click();
  await expect(page.getByText("Quité Clase de inglés.")).toBeVisible();
  await expect(agenda(page).getByText("Clase de inglés", { exact: true })).toHaveCount(0);
});

test("I6: a call that falls on the school pickup is flagged, and asking why shows the times", async ({ page }) => {
  await capture(page, "Tengo una llamada el jueves a la 1:30");

  await expect(page.getByText("Anoté la llamada con Clínica Sol el jueves a las 13:30.")).toBeVisible();
  const clashes = page.getByRole("list", { name: "Lo que se cruza" });
  await expect(clashes.getByText("Mañana se cruzan Llamada con Clínica Sol (13:30) y Salida de la escuela (14:00).")).toBeVisible();
  await expect(page.getByText("¿Quieres mover alguna de las dos o pedir apoyo para esa hora?")).toBeVisible();

  await page.getByRole("button", { name: "¿Por qué me preguntas esto?" }).click();
  await expect(page.getByText("Llamada con Clínica Sol (mañana a las 13:30): con la ida y la vuelta, te ocupa más o menos de 13:30 a 14:30.")).toBeVisible();
  await expect(page.getByText("Salida de la escuela (mañana a las 14:00): con la ida y la vuelta, te ocupa más o menos de 13:40 a 14:50.")).toBeVisible();
});

test("I3: opening kooki says what today holds, when to leave and what to pay, with no model call", async ({ page }) => {
  const today = page.getByRole("region", { name: "Hoy" });
  await expect(today.getByText("Junta con proveedores a las 12:25")).toBeVisible();
  await expect(today.getByText("Salida de la escuela de Sofi a las 14:00 · sal a las 13:40")).toBeVisible();
  await expect(today.getByText("Pago de Festival de invierno ($150): mañana")).toBeVisible();
  await expect(today.getByRole("listitem")).toHaveCount(3);
});

test("I7: saying the laundry is done restarts its cycle in Mi memoria", async ({ page }) => {
  const household = page.locator("section", { has: page.getByRole("heading", { name: "Casa y quehaceres", exact: true }) });
  const laundry = household.getByRole("listitem").filter({ hasText: "Ropa de color" });
  await expect(laundry.getByText("Última vez: domingo, 6 de diciembre. Sueles hacerlo cada 3 días.")).toBeVisible();

  await capture(page, "Ya lavé la ropa de color");
  await expect(page.getByText("Anoté que hoy lavaste la ropa de color.")).toBeVisible();
  await expect(laundry.getByText("Última vez: miércoles, 9 de diciembre. Sueles hacerlo cada 3 días.")).toBeVisible();
});

test("a question can be turned down with one tap, and it goes away", async ({ page }) => {
  await capture(page, "Tengo una llamada el jueves a la 1:30");
  const question = page.getByText("¿Quieres mover alguna de las dos o pedir apoyo para esa hora?");
  await expect(question).toBeVisible();
  await page.getByRole("button", { name: "Ahora no" }).click();
  await expect(question).toHaveCount(0);
  await expect(page.getByRole("button", { name: "¿Por qué me preguntas esto?" })).toHaveCount(0);
});
