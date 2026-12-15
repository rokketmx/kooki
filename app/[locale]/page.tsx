import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { Link } from "@/i18n/navigation";
import { InstallApp } from "../components/install/InstallApp";

// The card a judge or a saturated person sees in 5 seconds: the demo's real Now Card, rendered on a phone
// (390 px wide) in each language and color scheme. Sizes in CSS pixels; the files are at 2x.
const CARD = { es: { width: 350, height: 400 }, en: { width: 350, height: 376 } } as const;

export default function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  const t = useTranslations("Home");
  const lang = locale === "es" ? "es" : "en";
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 px-5 py-10 sm:px-6 sm:py-20">
      <p className="text-xl font-bold">kooki</p>
      <h1 className="text-4xl leading-tight font-bold">{t("pitch")}</h1>
      <div className="flex flex-col gap-3">
        <Link href="/demo" className="rounded-xl bg-accent px-6 py-4 text-center text-xl font-bold text-on-accent">
          {t("tryDemo")}
        </Link>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link href="/signup" className="rounded-xl border px-5 py-3 text-center text-lg">
            {t("createAccount")}
          </Link>
          <Link href="/login" className="min-h-11 px-2 py-3 text-center text-lg underline">
            {t("logIn")}
          </Link>
        </div>
      </div>
      <figure className="flex flex-col gap-3">
        <figcaption className="text-lg">{t("example")}</figcaption>
        {/* It looks like the real card, buttons included: a tap on it opens the demo rather than nothing. */}
        <Link href="/demo" aria-label={`${t("tryDemo")}: ${t("exampleAlt")}`} className="self-start rounded-2xl">
          <picture>
            <source media="(prefers-color-scheme: dark)" srcSet={`/landing/now-card.${lang}.dark.png`} />
            {/* A static picture with its own size: no image optimization, which would need server compute. */}
            <img
              src={`/landing/now-card.${lang}.light.png`}
              alt={t("exampleAlt")}
              width={CARD[lang].width}
              height={CARD[lang].height}
              className="h-auto max-w-full"
            />
          </picture>
        </Link>
      </figure>
      <p className="text-base text-muted">{t("notMedical")}</p>
      <InstallApp place="landing" />
    </main>
  );
}
