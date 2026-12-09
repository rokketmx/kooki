import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { SignedInHome } from "../../components/auth/SignedInHome";

export default function AppPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 px-6 py-16">
      <h1 className="text-3xl font-semibold">kooki</h1>
      <SignedInHome />
    </main>
  );
}
