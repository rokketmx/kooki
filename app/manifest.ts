import type { MetadataRoute } from "next";

// kooki as an installable app (PWA). It opens on /start, which picks the language and goes to the
// capture box; the shortcut opens it with the box focused, and the share sheet sends text to /share
// (USER-FLOWS I5). English names: one manifest for both languages, and English is the default.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "kooki",
    short_name: "kooki",
    description: "An outside working memory: say it once, get one next step.",
    lang: "en",
    start_url: "/start",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1e6b52",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Capture", url: "/start?capture=1", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] }],
    share_target: { action: "/share", method: "GET", params: { title: "title", text: "text", url: "url" } },
  };
}
