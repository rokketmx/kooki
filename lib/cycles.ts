import { daysBetween } from "./time";

// Restock and chore cycles (groceries.purchases, household.history): computed by code, never by the
// model (kooki-memoria). A cycle needs at least two dates.

export type Cycle = { avg_cycle_days: number | null; days_since: number | null };

export function cycleOf(dates: readonly string[], today: string): Cycle {
  const sorted = [...new Set(dates)].sort();
  if (sorted.length === 0) return { avg_cycle_days: null, days_since: null };
  const days_since = daysBetween(sorted.at(-1)!, today);
  if (sorted.length < 2) return { avg_cycle_days: null, days_since };
  const span = daysBetween(sorted[0], sorted.at(-1)!);
  return { avg_cycle_days: Math.max(1, Math.round(span / (sorted.length - 1))), days_since };
}

// Due once the usual cycle has passed, or will by tomorrow.
export function isDue({ avg_cycle_days, days_since }: Cycle): boolean {
  return avg_cycle_days !== null && days_since !== null && days_since >= avg_cycle_days - 1;
}

// The stored status of a grocery item: "on_list" stays until it's bought again.
export function groceryStatus(cycle: Cycle, current: string): "ok" | "due_soon" | "on_list" {
  if (current === "on_list") return "on_list";
  return isDue(cycle) ? "due_soon" : "ok";
}

export function choreStatus(cycle: Cycle): "ok" | "due_soon" {
  return isDue(cycle) ? "due_soon" : "ok";
}
