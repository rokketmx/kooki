import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { Link } from "@/i18n/navigation";
import { AdminPanel } from "../../components/admin/AdminPanel";

// A management page: kept out of search results.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AdminPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("Admin");
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 px-5 py-8 sm:px-6 sm:py-16">
      <Link href="/app" className="min-h-11 self-start py-2 text-lg underline">
        {t("back")}
      </Link>
      <h1 className="text-3xl font-semibold">{t("title")}</h1>
      <AdminPanel />
    </main>
  );
}
