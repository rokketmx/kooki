"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { backend } from "@/lib/backend/browser";

// The signed-in shell. Onboarding (H1b) and the Now Card (H2) grow from here.
export function SignedInHome() {
  const t = useTranslations("AppHome");
  const tAuth = useTranslations("Auth");
  const router = useRouter();
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    backend()
      .auth.getSession()
      .then(({ data }) => {
        if (data.session) setSignedIn(true);
        else router.replace("/login");
      });
  }, [router]);

  // Leaves even if the backend can't be reached: the local session is dropped either way.
  async function logOut() {
    await backend()
      .auth.signOut()
      .catch(() => undefined);
    router.replace("/");
  }

  if (!signedIn) return <p role="status">{tAuth("checking")}</p>;
  return (
    <div className="flex flex-col gap-6">
      <p className="text-lg">{t("signedIn")}</p>
      <button type="button" onClick={logOut} className="self-start rounded-xl border px-6 py-3 text-lg">
        {t("logOut")}
      </button>
    </div>
  );
}
