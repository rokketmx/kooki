import { describe, expect, it } from "vitest";
import { ideaTitle, nextReview, postpone, reviewRound } from "./ideas";

const ID = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const idea = (n: number, created: string, review_on: string) => ({ id: ID(n), text: `Idea ${n}`, created_at: `${created}T15:00:00.000Z`, review_on });

describe("reviewRound", () => {
  it("shows first the ideas whose day came (oldest first), then the newest, at most a round", () => {
    const ideas = [
      idea(1, "2026-12-01", "2026-12-05"),
      idea(2, "2026-12-14", "2026-12-19"),
      idea(3, "2026-11-20", "2026-11-21"),
      idea(4, "2026-12-15", "2026-12-19"),
      idea(5, "2026-12-10", "2026-12-12"),
      idea(6, "2026-12-13", "2026-12-19"),
      idea(7, "2026-12-12", "2026-12-19"),
    ];
    expect(reviewRound(ideas, "2026-12-15").map((i) => i.id)).toEqual([ID(3), ID(1), ID(5), ID(4), ID(2)]);
  });

  it("is empty with no ideas", () => {
    expect(reviewRound([], "2026-12-15")).toEqual([]);
  });
});

describe("nextReview and postpone", () => {
  it("brings an idea back on the next Saturday, never today", () => {
    expect(nextReview("2026-12-15")).toBe("2026-12-19");
    expect(nextReview("2026-12-19")).toBe("2026-12-26");
    expect(nextReview("2026-12-18")).toBe("2026-12-19");
  });

  it("changes only that idea, and is null when it's gone", () => {
    const doc = { ideas: [idea(1, "2026-12-01", "2026-12-05"), idea(2, "2026-12-02", "2026-12-05")] };
    expect(postpone(doc, ID(1), "2026-12-15")).toEqual({ ideas: [{ ...doc.ideas[0], review_on: "2026-12-19" }, doc.ideas[1]] });
    expect(postpone(doc, ID(9), "2026-12-15")).toBeNull();
  });
});

describe("ideaTitle", () => {
  it("keeps a short idea and cuts a long one between words, within 120 characters", () => {
    expect(ideaTitle("App de recetas")).toBe("App de recetas");
    const long = `${"palabra ".repeat(30)}fin`;
    const title = ideaTitle(long);
    expect(title.length).toBeLessThanOrEqual(120);
    expect(title.endsWith("palabra…")).toBe(true);
    expect(ideaTitle("x".repeat(200))).toBe(`${"x".repeat(119)}…`);
  });
});
