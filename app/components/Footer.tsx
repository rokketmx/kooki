import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { LanguageSwitch } from "./LanguageSwitch";

const SOURCE_CODE_URL = "https://github.com/rokketmx/kooki";

// AGPL-3.0 §13: every page links to the source code. The other language and the privacy notice are
// one tap away too.
export function Footer() {
  const t = useTranslations("Footer");
  return (
    <footer className="px-6 py-4 text-center text-base">
      <LanguageSwitch />{" "}
      <span aria-hidden="true">·</span>{" "}
      <Link href="/privacy" className="inline-block min-h-11 py-3 underline">
        {t("privacy")}
      </Link>{" "}
      <span aria-hidden="true">·</span>{" "}
      <a href={SOURCE_CODE_URL} className="inline-block min-h-11 py-3 underline" rel="noopener">
        {t("sourceCode")}
      </a>{" "}
      <span aria-hidden="true">·</span> AGPL-3.0
    </footer>
  );
}
