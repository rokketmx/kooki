import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRIVACY_VERSION } from "@/lib/memory/profile";
import { profileFromOnboarding, onboardingInput } from "@/lib/memory/schema";

const signedInUser = vi.fn();
const writeDoc = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/memory/write", () => ({ writeDoc }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), info: vi.fn() } }));

const { PATCH } = await import("./route");

const PROFILE = profileFromOnboarding(
  onboardingInput.parse({
    display_name: "Lucía",
    adult_confirmed: true,
    focus: ["kids_school"],
    day_start_hour: 7,
    overwhelm: null,
    sensitive_consent: true,
    privacy_version: PRIVACY_VERSION,
    tz: "America/Mexico_City",
    locale: "es",
  }),
  null,
);

// writeDoc runs the route's build against `current` and reports what a real write would.
function writesAgainst(current: Record<string, unknown> | null) {
  let written: unknown;
  writeDoc.mockImplementation(async (_db, _user, _doc, build) => {
    const next = build(current);
    if (typeof next === "string") return next;
    written = next;
    return "ok";
  });
  return () => written;
}

function patch(body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) {
  return PATCH(
    new Request("http://localhost/api/memory/profile_rules", { method: "PATCH", headers, body: JSON.stringify(body) }),
  );
}

describe("PATCH /api/memory/profile_rules", () => {
  beforeEach(() => {
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db: {} });
    writeDoc.mockReset();
  });

  it("changes the answers and keeps the rest of the profile", async () => {
    const written = writesAgainst(PROFILE);
    const response = await patch({ display_name: "Lu", overwhelm: "starting" });
    expect(response.status).toBe(200);
    expect(written()).toMatchObject({ display_name: "Lu", overwhelm: "starting", tz: "America/Mexico_City", focus: ["kids_school"] });
  });

  it("turns calorie estimates on and off, and takes no calorie goal", async () => {
    const written = writesAgainst(PROFILE);
    expect((await patch({ nutrition_mode: "calories" })).status).toBe(200);
    expect(written()).toMatchObject({ nutrition_mode: "calories", kcal_goal: null });
    expect((await patch({ nutrition_mode: "meals" })).status).toBe(200);
    expect(written()).toMatchObject({ nutrition_mode: "meals" });
    expect((await patch({ kcal_goal: 1200 })).status).toBe(400);
  });

  it("refuses fields outside the onboarding answers", async () => {
    writesAgainst(PROFILE);
    expect((await patch({ push_enabled: true })).status).toBe(400);
    expect(writeDoc).not.toHaveBeenCalled();
  });

  it("is 404 before onboarding created the profile", async () => {
    writesAgainst(null);
    expect((await patch({ display_name: "Lu" })).status).toBe(404);
  });

  it("refuses a cross-site request and a request without a session", async () => {
    expect((await patch({ display_name: "Lu" }, { "content-type": "application/json", "sec-fetch-site": "cross-site" })).status).toBe(403);
    signedInUser.mockResolvedValue(null);
    expect((await patch({ display_name: "Lu" })).status).toBe(401);
  });

  it("answers 409 on a version clash", async () => {
    writeDoc.mockResolvedValue("conflict");
    expect((await patch({ display_name: "Lu" })).status).toBe(409);
  });
});
