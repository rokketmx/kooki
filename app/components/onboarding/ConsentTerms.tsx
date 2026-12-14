import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

// Card B6 (USER-FLOWS §4): what kooki keeps, the privacy notice and the box to accept it. The same for a
// new account and for one that accepts a newer notice.
export function ConsentTerms({ accepted, onChange }: { accepted: boolean; onChange: (accepted: boolean) => void }) {
  const t = useTranslations("Onboarding.consent");
  return (
    <>
      <ul className="flex list-disc flex-col gap-1 pl-6 text-lg">
        <li>{t("line1")}</li>
        <li>{t("line2")}</li>
        <li>{t("line3")}</li>
        <li>{t("line4")}</li>
      </ul>
      {/* A new tab, so the answers on this page aren't lost. */}
      <Link href="/privacy" target="_blank" rel="noopener" className="inline-block min-h-11 py-2 text-lg underline">
        {t("privacyLink")}
        <span className="sr-only"> {t("newTab")}</span>
      </Link>
      <Checkbox checked={accepted} onChange={onChange} label={t("label")} />
    </>
  );
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <label className="flex items-start gap-3 rounded-xl border px-4 py-3 text-lg">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 size-6 shrink-0"
      />
      {label}
    </label>
  );
}
