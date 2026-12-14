import Link from "next/link";
import { LOCALE_NAMES } from "@/i18n/routing";
import { LanguageRedirect } from "./LanguageRedirect";

// Static page: the browser picks the language (no middleware, so "/" costs no server compute).
export default function RootPage() {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 px-6 py-24">
      <h1 className="text-4xl font-semibold">kooki</h1>
      <LanguageRedirect />
      <p className="flex gap-4 text-lg">
        <Link href="/en" lang="en" className="inline-block min-h-11 py-2 underline">
          {LOCALE_NAMES.en}
        </Link>
        <Link href="/es" lang="es" className="inline-block min-h-11 py-2 underline">
          {LOCALE_NAMES.es}
        </Link>
      </p>
    </main>
  );
}
