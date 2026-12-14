import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

// e2e runs against the local stack. `aws amplifygen3 local run` starts the backend and the dev server
// (which the local backend trusts). Turnstile uses Cloudflare's public always-pass TEST keys here, never real ones.
const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
const TURNSTILE_TEST_SECRET_KEY = "1x0000000000000000000000000000000AA";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  // The local auth service answers 502 when more browsers sign up and sign in at once.
  workers: 2,
  retries: 0,
  // The dev server compiles each page on first visit, which can take several seconds; on a busy machine
  // a sign-up with the six cards takes up to 30.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure" },
  projects: [
    // Lucía: iPhone SE viewport. Chromium stands in for WebKit until H3's mobile pass.
    { name: "lucia", testMatch: /(lucia|lucia-memory|lucia-capture|lucia-family|lucia-share|lucia-school|demo)\.spec\.ts/, use: { ...devices["iPhone SE"], defaultBrowserType: "chromium" } },
    // Mariana: a recent iPhone (USER-FLOWS personas).
    { name: "mariana", testMatch: "mariana.spec.ts", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" } },
    // Diego: a mid-range Android.
    { name: "diego", testMatch: "diego.spec.ts", use: { ...devices["Pixel 5"] } },
    // A judge trying the demo on a laptop.
    { name: "judge", testMatch: "judge.spec.ts", use: { ...devices["Desktop Chrome"] } },
    // Jaime as admin, on a laptop.
    { name: "admin", testMatch: "admin.spec.ts", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "aws amplifygen3 local run",
    url: "http://localhost:3000/en",
    timeout: 180_000,
    reuseExistingServer: true,
    // `local run` stops cleanly on Ctrl+C, not on SIGTERM.
    gracefulShutdown: { signal: "SIGINT", timeout: 15_000 },
    env: {
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: TURNSTILE_TEST_SITE_KEY,
      TURNSTILE_SECRET_KEY: TURNSTILE_TEST_SECRET_KEY,
      RATE_LIMIT_SECRET: randomBytes(32).toString("hex"),
      DEMO_SESSION_SECRET: randomBytes(32).toString("hex"),
      // No real model in e2e: a model id that doesn't exist sends every turn down the fallback path.
      BEDROCK_REGION: "us-east-2",
      BEDROCK_MODEL_ID: "e2e-no-model",
    },
  },
});
