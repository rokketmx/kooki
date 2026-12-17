import { describe, expect, it } from "vitest";
import type { LoadedDocs } from "./memory/schema";
import { nextUp } from "./next-up";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
// Wednesday 16 Dec 2026, 9:30 in Mexico City.
const AT = new Date("2026-12-16T15:30:00Z");
const TODAY = "2026-12-16";

type Item = NonNullable<LoadedDocs["followups"]>["items"][number];
const followup = (n: number, topic: string, status: Item["status"], next_check_at: string): Item => ({
  id: ID(n), topic, contact: null, status, created_at: "2026-12-14T16:00:00Z", next_check_at,
});
const idea = (n: number, review_on: string) => ({ id: ID(n), text: `Idea ${n}`, created_at: "2026-12-10T16:00:00Z", review_on });

describe("nextUp", () => {
  it("brings up the follow-up whose time has come, the earliest first, before anything else", () => {
    const docs: LoadedDocs = {
      followups: {
        items: [
          followup(1, "Reporte", "pending_send", "2026-12-16T15:00:00Z"),
          followup(2, "Cotizaciones", "waiting_reply", "2026-12-15T15:00:00Z"),
          followup(3, "Ya quedó", "done", "2026-12-14T15:00:00Z"),
        ],
      },
      parking_lot: { ideas: [idea(4, "2026-12-12")] },
    };
    expect(nextUp(docs, AT, TODAY)).toEqual({ kind: "followup", id: ID(2), topic: "Cotizaciones", contact: null, status: "waiting_reply", created_at: "2026-12-14T16:00:00Z" });
  });

  it("offers the ideas due for a look next, then a follow-up to send today, then any idea", () => {
    // 17:00 in Mexico City, later today.
    const later = followup(1, "Reporte", "pending_send", "2026-12-16T23:00:00Z");
    const waiting = followup(2, "Respuesta", "waiting_reply", "2026-12-17T15:00:00Z");
    expect(nextUp({ followups: { items: [later] }, parking_lot: { ideas: [idea(3, "2026-12-16"), idea(4, "2026-12-19")] } }, AT, TODAY)).toEqual({
      kind: "ideas",
      count: 2,
    });
    expect(nextUp({ followups: { items: [waiting, later] }, parking_lot: { ideas: [idea(3, "2026-12-19")] } }, AT, TODAY)).toMatchObject({
      kind: "followup",
      topic: "Reporte",
    });
    expect(nextUp({ followups: { items: [waiting] }, parking_lot: { ideas: [idea(3, "2026-12-19")] } }, AT, TODAY)).toEqual({ kind: "ideas", count: 1 });
  });

  it("keeps out one waiting for an answer until its time and one left for tomorrow, and says nothing when there's nothing", () => {
    const profile_rules = { tz: "America/Mexico_City" } as NonNullable<LoadedDocs["profile_rules"]>;
    expect(nextUp({ followups: { items: [followup(1, "Respuesta", "waiting_reply", "2026-12-17T15:00:00Z")] } }, AT, TODAY)).toBeNull();
    // Tomorrow at 8:00 in Mexico City.
    expect(nextUp({ profile_rules, followups: { items: [followup(2, "Reporte", "pending_send", "2026-12-17T14:00:00Z")] } }, AT, TODAY)).toBeNull();
    expect(nextUp({}, AT, TODAY)).toBeNull();
  });

  it("leaves the ideas out in fog mode: only a follow-up whose time has come", () => {
    const docs: LoadedDocs = {
      followups: { items: [followup(1, "Reporte", "pending_send", "2026-12-18T15:00:00Z")] },
      parking_lot: { ideas: [idea(2, "2026-12-12")] },
    };
    expect(nextUp(docs, AT, TODAY, true)).toBeNull();
    const due = { ...docs, followups: { items: [followup(1, "Reporte", "pending_send", "2026-12-16T09:00:00Z")] } };
    expect(nextUp(due, AT, TODAY, true)).toMatchObject({ kind: "followup", topic: "Reporte" });
  });
});
