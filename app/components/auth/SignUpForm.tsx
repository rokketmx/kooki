"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, type FormEvent } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { signUpErrorKey } from "@/lib/auth/error-key";
import { backend } from "@/lib/backend/browser";
import { forgetAccount } from "../capture/outbox";
import { AuthFields, AuthNotice } from "./AuthFields";
import { Turnstile } from "./Turnstile";

export function SignUpForm() {
  const t = useTranslations("SignUp");
  const tAuth = useTranslations("Auth");
  const locale = useLocale();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Refs, not state: the token and the pending tap are read by handlers, never rendered.
  const token = useRef<string | null>(null);
  const waitingForCheck = useRef(false);
  const form = useRef<HTMLFormElement>(null);

  // A tap before Turnstile finishes isn't lost: the form sends itself as soon as the token arrives.
  function receiveToken(next: string | null) {
    token.current = next;
    if (next && waitingForCheck.current) {
      waitingForCheck.current = false;
      form.current?.requestSubmit();
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const turnstileToken = token.current;
    if (!turnstileToken) {
      waitingForCheck.current = true;
      setNotice(tAuth("checking"));
      return;
    }
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email"));
    const password = String(fields.get("password"));
    setBusy(true);
    setNotice(null);
    try {
      const answer = await fetch("/api/auth/sign-up", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, turnstileToken }),
      });
      if (!answer.ok) {
        const body = await answer.json().catch(() => ({}));
        setNotice(tAuth(`errors.${signUpErrorKey(body.error)}`));
        return;
      }
      // It may be someone else's turn on this phone.
      forgetAccount();
      const { error } = await backend().auth.signIn.email({ email, password });
      if (error) {
        setNotice(tAuth("errors.signInAfterSignUp"));
        return;
      }
      router.replace("/app");
    } catch {
      setNotice(tAuth("errors.unavailable"));
    } finally {
      setBusy(false);
      // A Turnstile token is single use: a fresh widget issues a new one for the next try.
      token.current = null;
      setAttempt((n) => n + 1);
    }
  }

  return (
    <form ref={form} onSubmit={submit} className="flex flex-col gap-4">
      <AuthFields newPassword />
      <Turnstile
        key={attempt}
        locale={locale}
        onToken={receiveToken}
        onError={() => {
          waitingForCheck.current = false;
          setNotice(tAuth("errors.verificationFailed"));
        }}
      />
      <AuthNotice message={notice} />
      <button type="submit" aria-busy={busy} className="rounded-xl bg-foreground px-6 py-3 text-lg text-background aria-busy:opacity-80">
        {t("submit")}
      </button>
      <p>
        {t("haveAccount")}{" "}
        <Link href="/login" className="inline-block min-h-11 py-2 underline">
          {t("logIn")}
        </Link>
      </p>
    </form>
  );
}
