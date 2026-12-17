import { describe, expect, it } from "vitest";
import { settleFollowup } from "./followups";
import type { DocData } from "./memory/schema";

const ID = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
// Thursday 17 Dec 2026, 10:17 in Mexico City.
const AT = new Date("2026-12-17T16:17:30Z");
const TZ = "America/Mexico_City";
const doc: DocData["followups"] = {
  items: [
    { id: ID, topic: "cotizaciones pendientes", contact: null, status: "pending_send", created_at: "2026-12-15T16:00:00Z", next_check_at: "2026-12-16T16:00:00Z" },
    { id: OTHER, topic: "Reporte", contact: null, status: "waiting_reply", created_at: "2026-12-15T16:00:00Z", next_check_at: "2026-12-18T16:00:00Z" },
  ],
};

describe("settleFollowup", () => {
  it("marks it done with the time, and leaves the others alone", () => {
    const next = settleFollowup(doc, ID, "done", AT, TZ, 9)!;
    expect(next.items[0]).toMatchObject({ status: "done", done_at: "2026-12-17T16:17:00.000Z", next_check_at: "2026-12-16T16:00:00Z" });
    expect(next.items[1]).toEqual(doc.items[1]);
  });

  it("brings it back tomorrow at the hour the person starts the day, or 8", () => {
    // 9:00 in Mexico City is 15:00 UTC.
    expect(settleFollowup(doc, ID, "tomorrow", AT, TZ, 9)!.items[0]).toMatchObject({ status: "pending_send", next_check_at: "2026-12-18T15:00:00.000Z" });
    expect(settleFollowup(doc, ID, "tomorrow", AT, TZ, null)!.items[0].next_check_at).toBe("2026-12-18T14:00:00.000Z");
  });

  it("has nothing to settle for an id it doesn't have, or one already done", () => {
    expect(settleFollowup(doc, "00000000-0000-4000-8000-000000000009", "done", AT, TZ, 9)).toBeNull();
    const done = settleFollowup(doc, ID, "done", AT, TZ, 9)!;
    expect(settleFollowup(done, ID, "tomorrow", AT, TZ, 9)).toBeNull();
  });

  it("still lands on the hour when daylight saving time changes overnight", () => {
    // New York moves to summer time on 8 Mar 2026 at 2:00: 9:00 that day is 13:00 UTC, not 14:00.
    const night = new Date("2026-03-08T03:30:00Z");
    expect(settleFollowup(doc, ID, "tomorrow", night, "America/New_York", 9)!.items[0].next_check_at).toBe("2026-03-08T13:00:00.000Z");
  });
});
