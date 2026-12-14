import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { Link } from "@/i18n/navigation";
import { InstallApp } from "../components/install/InstallApp";

export default function Home({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("Home");
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 px-5 py-10 sm:px-6 sm:py-24">
      <h1 className="text-4xl font-semibold">kooki</h1>
      <p className="text-lg">{t("pitch")}</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href="/demo" className="rounded-xl bg-foreground px-6 py-3 text-center text-lg text-background">
          {t("tryDemo")}
        </Link>
        <Link href="/signup" className="rounded-xl border px-6 py-3 text-center text-lg">
          {t("createAccount")}
        </Link>
        <Link href="/login" className="min-h-11 px-2 py-3 text-center text-lg underline">
          {t("logIn")}
        </Link>
      </div>
      <p className="text-sm opacity-80">{t("notMedical")}</p>
      <InstallApp place="landing" />
    </main>
  );
}
