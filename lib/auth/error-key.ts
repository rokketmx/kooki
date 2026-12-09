// Maps an auth failure to a key under "Auth.errors" in messages/*.json. Neutral wording, no details:
// a blocked account gets the same calm sentence as any other unavailable one.
export type AuthErrorKey =
  | "invalidInput"
  | "verificationFailed"
  | "tooManyAttempts"
  | "unavailable"
  | "wrongCredentials"
  | "slowDown"
  | "accountUnavailable";

const SIGN_UP_ERRORS: Record<string, AuthErrorKey> = {
  invalid_input: "invalidInput",
  verification_failed: "verificationFailed",
  too_many_attempts: "tooManyAttempts",
};

// From POST /api/auth/sign-up's { error } body.
export function signUpErrorKey(code: unknown): AuthErrorKey {
  return (typeof code === "string" && SIGN_UP_ERRORS[code]) || "unavailable";
}

// From the backend SDK's sign-in error ({ code, status }).
export function signInErrorKey(error: { code?: string; status?: number }): AuthErrorKey {
  if (error.code === "INVALID_EMAIL_OR_PASSWORD") return "wrongCredentials";
  if (error.code === "BANNED_USER") return "accountUnavailable";
  if (error.status === 429) return "slowDown";
  return "unavailable";
}
