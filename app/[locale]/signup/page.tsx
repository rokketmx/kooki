import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { SignUpForm } from "../../components/auth/SignUpForm";

export default function SignUpPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("SignUp");
  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-6 py-16">
      <h1 className="text-3xl font-semibold">{t("title")}</h1>
      <SignUpForm />
    </main>
  );
}
