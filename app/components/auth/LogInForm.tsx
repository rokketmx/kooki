"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { signInErrorKey } from "@/lib/auth/error-key";
import { backend } from "@/lib/backend/browser";
import { forgetAccount } from "../capture/outbox";
import { AuthFields, AuthNotice } from "./AuthFields";

// Signs in straight against the backend (its own per-address limits apply); no account is created here.
export function LogInForm() {
  const t = useTranslations("LogIn");
  const tAuth = useTranslations("Auth");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setNotice(null);
    // It may be someone else's turn on this phone.
    forgetAccount();
    try {
      const { error } = await backend().auth.signIn.email({
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
      if (error) {
        setNotice(tAuth(`errors.${signInErrorKey(error)}`));
        return;
      }
      router.replace("/app");
    } catch {
      setNotice(tAuth("errors.unavailable"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <AuthFields newPassword={false} />
      <AuthNotice message={notice} />
      <button type="submit" aria-busy={busy} className="rounded-xl bg-foreground px-6 py-3 text-lg text-background aria-busy:opacity-80">
        {t("submit")}
      </button>
      <p>
        {t("noAccount")}{" "}
        <Link href="/signup" className="inline-block min-h-11 py-2 underline">
          {t("createAccount")}
        </Link>
      </p>
    </form>
  );
}
