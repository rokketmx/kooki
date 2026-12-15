import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible } from "next/font/google";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { AppInstall } from "../components/AppInstall";
import { Footer } from "../components/Footer";
import "../globals.css";

type Props = Readonly<{ children: ReactNode; params: Promise<{ locale: string }> }>;

// Static-first: every locale is prerendered at build, so no page needs server compute.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

// Made for legibility (letters that don't mirror each other) and under the SIL Open Font License. Next.js
// downloads it at build and serves it from this app: the browser never asks Google for it.
const atkinson = Atkinson_Hyperlegible({ subsets: ["latin"], weight: ["400", "700"], display: "swap", variable: "--font-atkinson" });

// The accent of globals.css, for the system bars of the installed app.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1e6b52" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export async function generateMetadata({ params }: Omit<Props, "children">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Meta" });
  return {
    title: "kooki",
    description: t("description"),
    appleWebApp: { capable: true, title: "kooki", statusBarStyle: "default" },
    icons: { apple: "/icons/apple-touch-icon.png" },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    <html lang={locale} className={`h-full antialiased ${atkinson.variable}`}>
      <body className="flex min-h-full flex-col">
        <NextIntlClientProvider>
          <AppInstall />
          <div className="flex-1">{children}</div>
          <Footer />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
