import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { Link } from "@/i18n/navigation";
import { Settings } from "../../../components/settings/Settings";

export default function SettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("Settings");
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 px-5 py-8 sm:px-6 sm:py-16">
      <Link href="/app" className="min-h-11 self-start py-2 text-lg underline">
        {t("back")}
      </Link>
      <h1 className="text-3xl font-semibold">{t("title")}</h1>
      <Settings />
    </main>
  );
}
