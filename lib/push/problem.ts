// Why a device couldn't turn the daily card on: code words only, never what the browser wrote. Apart from
// the zod schemas (subscription.ts) so the browser doesn't load them.
export const PUSH_STEPS = ["service_worker", "subscribe", "save"] as const;
export const PUSH_REASONS = [
  "AbortError",
  "InvalidStateError",
  "NetworkError",
  "NotAllowedError",
  "NotSupportedError",
  "TypeError",
  "timeout",
  "refused",
  "other",
] as const;

export type PushProblem = { step: (typeof PUSH_STEPS)[number]; reason: (typeof PUSH_REASONS)[number] };
