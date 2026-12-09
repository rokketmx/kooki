import { describe, expect, it, vi } from "vitest";
import type { UserBackend } from "@/lib/auth/server";
import { writeDoc } from "./write";

type Step = { data?: unknown; error?: { code: string } | null };

// A stand-in for the Data API client: each awaited query takes the next scripted answer, and every
// call is recorded so the test can check the filters and the payload.
function fakeDb(steps: Step[]) {
  const calls: { method: string; args: unknown[] }[] = [];
  const queue = [...steps];
  const builder: Record<string, unknown> = {};
  for (const method of ["from", "select", "eq", "insert", "update", "maybeSingle"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  }
  builder.then = (resolve: (value: Step) => void) => {
    const next = queue.shift() ?? {};
    resolve({ data: next.data ?? null, error: next.error ?? null });
  };
  return { db: builder as unknown as UserBackend, calls };
}

const build = vi.fn((current: Record<string, unknown> | null) => ({ ...current, name: "Lucía" }));

describe("writeDoc", () => {
  it("inserts the document the first time", async () => {
    const { db, calls } = fakeDb([{ data: null }, {}]);
    expect(await writeDoc(db, "u1", "profile_rules", build)).toBe("ok");
    expect(calls).toContainEqual({ method: "insert", args: [{ doc: "profile_rules", content: { name: "Lucía" } }] });
  });

  it("updates only the version it read, scoped to the signed-in user", async () => {
    const { db, calls } = fakeDb([{ data: { version: 3, content: { tz: "UTC" } } }, { data: [{ version: 4 }] }]);
    expect(await writeDoc(db, "u1", "profile_rules", build)).toBe("ok");
    const update = calls.find((c) => c.method === "update")!.args[0] as Record<string, unknown>;
    expect(update).toMatchObject({ content: { tz: "UTC", name: "Lucía" }, version: 4 });
    expect(calls).toContainEqual({ method: "eq", args: ["user_id", "u1"] });
    expect(calls).toContainEqual({ method: "eq", args: ["version", 3] });
  });

  it("reads again and retries once when the version changed", async () => {
    const { db } = fakeDb([
      { data: { version: 3, content: {} } },
      { data: [] },
      { data: { version: 4, content: {} } },
      { data: [{ version: 5 }] },
    ]);
    expect(await writeDoc(db, "u1", "profile_rules", build)).toBe("ok");
  });

  it("reports a conflict after a second clash", async () => {
    const { db } = fakeDb([
      { data: { version: 3, content: {} } },
      { data: [] },
      { data: { version: 4, content: {} } },
      { data: [] },
    ]);
    expect(await writeDoc(db, "u1", "profile_rules", build)).toBe("conflict");
  });

  it("treats two first inserts racing as a clash, then updates", async () => {
    const { db } = fakeDb([
      { data: null },
      { error: { code: "23505" } },
      { data: { version: 1, content: {} } },
      { data: [{ version: 2 }] },
    ]);
    expect(await writeDoc(db, "u1", "profile_rules", build)).toBe("ok");
  });

  it("reports a failure when the read fails", async () => {
    const { db } = fakeDb([{ error: { code: "PGRST301" } }]);
    expect(await writeDoc(db, "u1", "profile_rules", build)).toBe("failed");
  });
});

describe("writeDoc stops", () => {
  it("writes nothing when the build finds nothing to change", async () => {
    const { db, calls } = fakeDb([{ data: { version: 1, content: {} } }]);
    expect(await writeDoc(db, "u1", "parking_lot", () => "missing")).toBe("missing");
    expect(calls.some((c) => c.method === "update" || c.method === "insert")).toBe(false);
  });

  it("reports a document over the size limit as invalid", async () => {
    const { db } = fakeDb([{ data: { version: 1, content: {} } }, { error: { code: "23514" } }]);
    expect(await writeDoc(db, "u1", "parking_lot", () => ({ ideas: [] }))).toBe("invalid");
  });
});
