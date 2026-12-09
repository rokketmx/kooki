const SOURCE_CODE_URL = "https://github.com/rokketmx/kooki";

export function Footer() {
  return (
    <footer className="px-6 py-4 text-center text-sm opacity-70">
      <a href={SOURCE_CODE_URL} className="underline" rel="noopener">
        Source code
      </a>{" "}
      · AGPL-3.0
    </footer>
  );
}
