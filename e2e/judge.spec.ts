import { expect, test } from "@playwright/test";

// USER-FLOWS G: a judge, on a laptop, in English, with the backend paused and Bedrock out: nothing but
// kooki's static pages answers. The whole walk still works on scripted replies, and the content
// security policy blocks nothing kooki needs.
test("G: the whole walk works with the backend and the model down", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) blocked.push(message.text());
  });
  await page.route("http://localhost:3001/**", (route) => route.abort());
  await page.route("**/api/**", (route) => route.abort());

  await page.goto("/en");
  await page.getByRole("link", { name: "Try the demo" }).click();
  await expect(page.getByRole("heading", { name: "Alex's memory" })).toBeVisible();

  // A messy thought: one action, one question, and why kooki asks it.
  const box = page.getByRole("textbox", { name: "What's on your mind?" });
  const save = page.getByRole("button", { name: "Save", exact: true }).first();
  await box.fill("we're out of milk");
  await save.click();
  await expect(page.getByText("I put milk on the grocery list.")).toBeVisible();
  await page.getByRole("button", { name: "Why are you asking me this?" }).click();
  await expect(page.getByText(/^Coffee beans: you bought it 16 days ago/)).toBeVisible();

  // The sample flyer becomes an event with its fee.
  await page.getByRole("button", { name: "Use the sample flyer" }).click();
  await expect(page.getByRole("img", { name: "The photo you're about to save" })).toBeVisible();
  await save.click();
  await expect(page.getByText("I read the flyer", { exact: false })).toBeVisible();
  const calendar = page.locator("section", { has: page.getByRole("heading", { name: "Calendar", exact: true }) });
  await expect(calendar.getByText("School play", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Make it smaller" }).click();
  await expect(page.getByRole("button", { name: "Done: Gather what you need in one place" })).toBeVisible();

  // My memory, as JSON, and what kooki learned.
  await calendar.getByText("Show JSON").click();
  await expect(calendar.locator("pre")).toContainText("School play");
  await expect(page.getByRole("heading", { name: "What I learned about you" })).toBeVisible();

  expect(blocked).toEqual([]);
});

test("G5: sign-up loads Turnstile within the content security policy", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) blocked.push(message.text());
  });
  const response = await page.goto("/en/signup");
  expect(response!.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  await expect.poll(() => page.evaluate(() => "turnstile" in window)).toBe(true);
  expect(blocked).toEqual([]);
});
