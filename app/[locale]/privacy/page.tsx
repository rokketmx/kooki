import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { PRIVACY_VERSION } from "@/lib/memory/profile";

const SECTIONS = ["who", "what", "notAsked", "sensitive", "purposes", "processors", "retention", "rights", "changes"] as const;
// "what" and "processors" are lists: one thing per line is easier to scan than one long paragraph.
const WHAT_ITEMS = ["account", "name", "answers", "captures", "photos", "usage", "push", "device"] as const;
const PROCESSOR_ITEMS = ["aws", "voice", "push", "signup"] as const;

// Static privacy notice (LFPDPPP), versioned: consent in onboarding card B6 is stored with this version.
export default function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("Privacy");
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 px-6 py-16">
      <h1 className="text-3xl font-semibold">{t("title")}</h1>
      <p className="text-base">{t("version", { version: PRIVACY_VERSION })}</p>
      <p className="rounded-xl border px-4 py-3 text-base">{t("draft")}</p>
      {SECTIONS.map((section) => (
        <section key={section} className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">{t(`sections.${section}.title`)}</h2>
          {section === "what" ? (
            <ul className="flex list-disc flex-col gap-1 pl-6 text-lg">
              {WHAT_ITEMS.map((item) => (
                <li key={item}>{t(`sections.what.items.${item}`)}</li>
              ))}
            </ul>
          ) : section === "processors" ? (
            <ul className="flex list-disc flex-col gap-1 pl-6 text-lg">
              {PROCESSOR_ITEMS.map((item) => (
                <li key={item}>{t(`sections.processors.items.${item}`)}</li>
              ))}
            </ul>
          ) : (
            <p className="text-lg">{t(`sections.${section}.body`)}</p>
          )}
        </section>
      ))}
    </main>
  );
}
