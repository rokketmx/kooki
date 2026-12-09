"use client";

import { useTranslations } from "next-intl";

// Email + password inputs shared by sign-up and log-in. Large targets, labels always visible.
export function AuthFields({ newPassword }: { newPassword: boolean }) {
  const t = useTranslations("Auth");
  return (
    <>
      <label className="flex flex-col gap-1 text-lg">
        {t("email")}
        <input
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
          className="rounded-xl border px-4 py-3"
        />
      </label>
      <label className="flex flex-col gap-1 text-lg">
        {t("password")}
        <input
          name="password"
          type="password"
          required
          minLength={10}
          maxLength={128}
          autoComplete={newPassword ? "new-password" : "current-password"}
          aria-describedby={newPassword ? "password-hint" : undefined}
          className="rounded-xl border px-4 py-3"
        />
        {newPassword && (
          <span id="password-hint" className="text-base">
            {t("passwordHint")}
          </span>
        )}
      </label>
    </>
  );
}

// A calm, non-red notice for a failed attempt, placed above the submit button so the phone keyboard
// doesn't hide it; announced to screen readers.
export function AuthNotice({ message }: { message: string | null }) {
  return (
    <p role="status" aria-live="polite" className="min-h-6 text-base">
      {message}
    </p>
  );
}
