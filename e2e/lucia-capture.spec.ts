import { randomUUID } from "node:crypto";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { expect, test } from "@playwright/test";
import { PRIVACY_VERSION } from "../lib/memory/profile";

// Lucía's phone (iPhone SE). USER-FLOWS C, fallback path: the model can't be reached (the e2e server
// runs with a model id that doesn't exist), so the capture is parked and nothing she typed is lost;
// a photo nobody could read isn't kept, and stays in the box to try again.
const admin = createServerAdmin({ baseUrl: "http://localhost:3001/auth" });
const email = `e2e-lucia-c-${randomUUID()}@kooki.invalid`;
const password = "e2e-lucia-password";
const CAPTURE = "Festival el viernes, llevar disfraz de animal";

test.afterAll(async () => {
  const { data } = await admin.listUsers({ search: { field: "email", value: email } });
  const user = data?.users.find((u) => u.email === email);
  if (user) await admin.deleteUser({ userId: user.id });
});

test("C: with the model unavailable, Lucía's text lands in her parked ideas and her photo stays in the box", async ({ page }) => {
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
      privacy_version: PRIVACY_VERSION,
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

  // A photo of the flyer, with no text: the model can't read it, so nothing is kept and the photo
  // stays in the box. The JPEG is drawn in the page, so the repo holds no test images.
  const jpeg = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 1200;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#f5e6c8";
    ctx.fillRect(0, 0, 1600, 1200);
    ctx.fillStyle = "#222";
    ctx.font = "80px sans-serif";
    ctx.fillText("Festival viernes 13", 100, 300);
    return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
  });
  await page.locator('input[type="file"]').setInputFiles({ name: "circular.jpg", mimeType: "image/jpeg", buffer: Buffer.from(jpeg, "base64") });
  await expect(page.getByRole("img", { name: "La foto que vas a guardar" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cambiar foto" })).toBeVisible();
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("No pude leer la foto ahora. Sigue aquí para intentarlo otra vez.")).toBeVisible();
  await expect(page.getByRole("img", { name: "La foto que vas a guardar" })).toBeVisible();
  await page.getByRole("button", { name: "Quitar foto" }).click();
  await expect(page.getByRole("img", { name: "La foto que vas a guardar" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Añadir foto" })).toBeFocused();

  await page.getByRole("link", { name: "Mi memoria" }).click();
  await expect(page.getByRole("heading", { name: "Ideas estacionadas" })).toBeVisible();
  await expect(page.getByText(CAPTURE, { exact: true })).toBeVisible();
});
