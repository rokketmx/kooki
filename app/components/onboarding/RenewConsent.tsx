"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "@/i18n/navigation";
import { PRIVACY_VERSION } from "@/lib/memory/profile";
import { ConsentTerms } from "./ConsentTerms";

// The privacy notice changed for someone who already has their memory: only the consent card, and the
// answers they gave before stay as they are. `onMissing`: the server found no earlier onboarding to renew.
export function RenewConsent({ onMissing }: { onMissing: () => void }) {
  const t = useTranslations("Onboarding.renew");
  const tAuth = useTranslations("Auth");
  const router = useRouter();
  const [accepted, setAccepted] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  // The card comes in after a check, so focus goes to its title and a screen reader announces it.
  useEffect(() => heading.current?.focus(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!accepted) return setNotice(t("needed"));
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/onboarding", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sensitive_consent: true, privacy_version: PRIVACY_VERSION }),
      });
      if (response.ok) router.replace("/app");
      else if (response.status === 401) router.replace("/login");
      else if (response.status === 409) {
        // A newer notice came out with this page open: load it again to show that one.
        if ((await response.json()).error === "notice_changed") window.location.reload();
        else onMissing();
      }
      else setNotice(tAuth("errors.unavailable"));
    } catch {
      setNotice(tAuth("errors.unavailable"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">
        {t("title")}
      </h1>
      <p className="text-lg">{t("intro")}</p>
      <ConsentTerms
        accepted={accepted}
        onChange={(next) => {
          setNotice(null);
          setAccepted(next);
        }}
      />
      <p role="status" aria-live="polite" className="min-h-6 text-base">
        {notice}
      </p>
      <button type="submit" aria-busy={busy} className="rounded-xl bg-foreground px-6 py-3 text-lg text-background aria-busy:opacity-80">
        {t("submit")}
      </button>
    </form>
  );
}
