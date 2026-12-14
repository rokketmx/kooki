import { expect, test } from "@playwright/test";
import { newAccount, removeAccount, start, type Account } from "./account";

// Lucía's phone (iPhone SE). USER-FLOWS I1: she asked for help with kids and school, so after her first
// capture kooki asks for the school schedule, once. e2e has no model: the turn's answer is played here.
let lucia: Account | undefined;
test.afterEach(() => removeAccount(lucia));

test("I1: after the first capture, kooki asks once for the school schedule", async ({ page }) => {
  test.setTimeout(90_000);
  lucia = await newAccount("lucia-school");
  await start(page, lucia, { display_name: "Lucía", focus: ["kids_school", "home"] });
  await page.route("**/api/turn", (route) =>
    route.fulfill({
      json: {
        mode: "ai",
        reply: { text: "Anotado el festival.", hint: null, question: null, next_action: null },
        unsaved: 0,
        archived: 0,
        deadlines: [],
        free_minutes: 0,
      },
    }),
  );

  const box = page.getByRole("textbox", { name: "¿Qué traes en la cabeza?" });
  const ask = page.getByRole("region", { name: "¿Me cuentas los horarios de la escuela?" });
  await box.fill("Festival el viernes");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Sí, te cuento" }).click();
  await expect(ask).toHaveCount(0);
  await expect(box).toBeFocused();
  // Installing kooki waits for the next answer: one thing at a time.
  const install = page.getByRole("button", { name: "Cómo instalar kooki" });
  await expect(install).toHaveCount(0);

  const answered = page.waitForResponse("**/api/turn");
  await box.fill("Otra cosa");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await answered;
  await expect(box).toHaveValue("");
  await page.waitForTimeout(500);
  await expect(ask).toHaveCount(0);
  await expect(install).toBeVisible();

  // Fog mode pauses it.
  await page.getByRole("switch", { name: "Modo niebla" }).click();
  await expect(install).toHaveCount(0);
});
