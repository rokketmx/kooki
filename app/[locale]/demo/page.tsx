import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { Link } from "@/i18n/navigation";
import { DemoHome } from "../../components/demo/DemoHome";

export default function DemoPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("Demo");
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 px-5 py-4 sm:gap-6 sm:px-6 sm:py-16">
      <Link href="/" className="min-h-11 self-start py-2 text-lg underline">
        {t("back")}
      </Link>
      <h1 className="text-2xl font-semibold sm:text-3xl">{t("title")}</h1>
      <DemoHome />
    </main>
  );
}
