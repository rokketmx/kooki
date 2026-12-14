// "Hazlo más pequeño" (SPEC D3): the code, not the model, decides how long each step may take and
// makes the 3 steps fit in the free time before the next thing today.

export type Step = { title: string; minutes: number };

// The longest a step may be. "Lo que aprendí de ti" may lower it (learned step_minutes, lib/learning.ts).
export const STEP_MINUTES = 5;

// Each step is capped at `stepMinutes`; while the steps don't fit in `free`, the longest one loses a
// minute (never below 1). `fits` is false only when even 1 minute each doesn't fit.
export function fitSteps(steps: readonly Step[], free: number, stepMinutes = STEP_MINUTES): { steps: Step[]; fits: boolean } {
  const fitted = steps.map((step) => ({ title: step.title, minutes: Math.min(Math.max(1, Math.round(step.minutes)), stepMinutes) }));
  let total = fitted.reduce((sum, step) => sum + step.minutes, 0);
  while (total > free) {
    const longest = fitted.reduce((top, step) => (step.minutes > top.minutes ? step : top));
    if (longest.minutes === 1) break;
    longest.minutes -= 1;
    total -= 1;
  }
  return { steps: fitted, fits: total <= free };
}
