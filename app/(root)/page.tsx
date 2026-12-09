import Link from "next/link";
import { LanguageRedirect } from "./LanguageRedirect";

// Static page: the browser picks the language (no middleware, so "/" costs no server compute).
// Language names are shown in their own language, so they stay outside the message files.
export default function RootPage() {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 px-6 py-24">
      <h1 className="text-4xl font-semibold">kooki</h1>
      <LanguageRedirect />
      <p className="flex gap-4 text-lg">
        <Link href="/en" lang="en" className="inline-block min-h-11 py-2 underline">
          English
        </Link>
        <Link href="/es" lang="es" className="inline-block min-h-11 py-2 underline">
          Español
        </Link>
      </p>
    </main>
  );
}
