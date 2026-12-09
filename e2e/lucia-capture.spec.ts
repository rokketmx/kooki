import { randomUUID } from "node:crypto";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { expect, test } from "@playwright/test";

// Lucía's phone (iPhone SE). USER-FLOWS C, fallback path: the model can't be reached (the e2e server
// runs with a model id that doesn't exist), so the capture is parked and nothing she typed is lost.
const admin = createServerAdmin({ baseUrl: "http://localhost:3001/auth" });
const email = `e2e-lucia-c-${randomUUID()}@kooki.invalid`;
const password = "e2e-lucia-password";
const CAPTURE = "Festival el viernes, llevar disfraz de animal";

test.afterAll(async () => {
  const { data } = await admin.listUsers({ search: { field: "email", value: email } });
  const user = data?.users.find((u) => u.email === email);
  if (user) await admin.deleteUser({ userId: user.id });
});

test("C: with the model unavailable, Lucía's capture lands in her parked ideas", async ({ page }) => {
  test.setTimeout(90_000);
  await admin.createUser({ email, password, name: "kooki" });

  await page.goto("/es/login");
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/es\/app\/onboarding$/);

  const onboarded = await page.request.post("/api/onboarding", {
    data: {
      display_name: "Lucía",
      adult_confirmed: true,
      focus: ["kids_school"],
      day_start_hour: 7,
      overwhelm: null,
      sensitive_consent: true,
      tz: "America/Mexico_City",
      locale: "es",
    },
  });
  expect(onboarded.status()).toBe(200);

  await page.goto("/es/app");
  const box = page.getByRole("textbox", { name: "¿Qué traes en la cabeza?" });
  await expect(box).toHaveAttribute("placeholder", "Ej.: el viernes hay festival, llevar disfraz");
  await box.fill(CAPTURE);
  await page.getByRole("button", { name: "Guardar" }).click();

  await expect(page.getByText("Lo guardé en tus ideas estacionadas. Lo ordenamos después, sin prisa.")).toBeVisible();
  await expect(box).toHaveValue("");

  await page.getByRole("link", { name: "Mi memoria" }).click();
  await expect(page.getByRole("heading", { name: "Ideas estacionadas" })).toBeVisible();
  await expect(page.getByText(CAPTURE, { exact: true })).toBeVisible();
});
