import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { SignedInHome } from "../../components/auth/SignedInHome";

export default function AppPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 px-5 py-4 sm:gap-6 sm:px-6 sm:py-16">
      <h1 className="text-2xl font-semibold sm:text-3xl">kooki</h1>
      <SignedInHome />
    </main>
  );
}
