import { describe, expect, it } from "vitest";
import type { DocData } from "./memory/schema";
import { isAway, staleFollowups } from "./restart";

const AT = new Date("2026-12-13T15:00:00Z");
const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const item = (n: number, next_check_at: string, status: "pending_send" | "waiting_reply" | "done" = "waiting_reply") => ({
  id: ID(n), topic: `Tema ${n}`, contact: null, status, created_at: "2026-12-01T15:00:00Z", next_check_at,
});

describe("isAway", () => {
  it("is true once no document changed in 3 days", () => {
    expect(isAway(["2026-12-10T15:00:00Z", "2026-12-09T10:00:00Z"], AT)).toBe(true);
    expect(isAway(["2026-12-10T15:00:01Z", "2026-12-01T10:00:00Z"], AT)).toBe(false);
  });

  it("is false without memory or with unreadable dates", () => {
    expect(isAway([], AT)).toBe(false);
    expect(isAway(["not a date"], AT)).toBe(false);
  });
});

describe("staleFollowups", () => {
  it("picks open follow-ups whose check came round more than 3 days ago", () => {
    const followups: DocData["followups"] = {
      items: [
        item(1, "2026-12-09T15:00:00Z"),
        item(2, "2026-12-11T15:00:00Z"),
        item(3, "2026-12-01T15:00:00Z", "done"),
        item(4, "2026-12-02T15:00:00Z", "pending_send"),
      ],
    };
    expect(staleFollowups(followups, AT)).toEqual([ID(1), ID(4)]);
    expect(staleFollowups(undefined, AT)).toEqual([]);
  });
});
