import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { Onboarding } from "../../../components/onboarding/Onboarding";

export default function OnboardingPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-6 py-10">
      <Onboarding />
    </main>
  );
}
