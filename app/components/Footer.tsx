import { useTranslations } from "next-intl";

const SOURCE_CODE_URL = "https://github.com/rokketmx/kooki";

// AGPL-3.0 §13: every page links to the source code.
export function Footer() {
  const t = useTranslations("Footer");
  return (
    <footer className="px-6 py-4 text-center text-sm opacity-80">
      <a href={SOURCE_CODE_URL} className="inline-block min-h-11 py-3 underline" rel="noopener">
        {t("sourceCode")}
      </a>{" "}
      · AGPL-3.0
    </footer>
  );
}
