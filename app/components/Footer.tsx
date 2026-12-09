import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

const SOURCE_CODE_URL = "https://github.com/rokketmx/kooki";

// AGPL-3.0 §13: every page links to the source code. The privacy notice is one tap away too.
export function Footer() {
  const t = useTranslations("Footer");
  return (
    <footer className="px-6 py-4 text-center text-base">
      <Link href="/privacy" className="inline-block min-h-11 py-3 underline">
        {t("privacy")}
      </Link>{" "}
      ·{" "}
      <a href={SOURCE_CODE_URL} className="inline-block min-h-11 py-3 underline" rel="noopener">
        {t("sourceCode")}
      </a>{" "}
      · AGPL-3.0
    </footer>
  );
}
