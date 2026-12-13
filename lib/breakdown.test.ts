import { describe, expect, it } from "vitest";
import { fitSteps } from "./breakdown";

const steps = (...minutes: number[]) => minutes.map((m, n) => ({ title: `Step ${n + 1}`, minutes: m }));
const total = (list: { minutes: number }[]) => list.reduce((sum, step) => sum + step.minutes, 0);

describe("fitSteps", () => {
  it("caps each step at the step length", () => {
    expect(fitSteps(steps(12, 4, 30), 240).steps.map((s) => s.minutes)).toEqual([5, 4, 5]);
    expect(fitSteps(steps(12, 4, 30), 240, 3).steps.map((s) => s.minutes)).toEqual([3, 3, 3]);
  });

  it("keeps steps that already fit as they are", () => {
    expect(fitSteps(steps(2, 3, 5), 25)).toEqual({ steps: steps(2, 3, 5), fits: true });
  });

  it("shortens the longest steps until they fit in the free time", () => {
    const fitted = fitSteps(steps(5, 5, 2), 7);
    expect(fitted.fits).toBe(true);
    expect(total(fitted.steps)).toBe(7);
    expect(fitted.steps.map((s) => s.minutes)).toEqual([2, 3, 2]);
  });

  it("never goes below a minute a step, and says when even that doesn't fit", () => {
    expect(fitSteps(steps(5, 5, 5), 3)).toEqual({ steps: steps(1, 1, 1), fits: true });
    expect(fitSteps(steps(5, 5, 5), 1)).toEqual({ steps: steps(1, 1, 1), fits: false });
    expect(fitSteps(steps(5, 5, 5), 0).fits).toBe(false);
  });

  it("rounds odd model minutes and lifts anything under a minute", () => {
    expect(fitSteps(steps(0, 2.6, 1), 60).steps.map((s) => s.minutes)).toEqual([1, 3, 1]);
  });
});
