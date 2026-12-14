import { MAX_INPUT } from "@/lib/capture";

// What the share sheet sends to /share (USER-FLOWS I5) as one capture: apps fill title, text and url
// differently (WhatsApp sends only text; some apps repeat the link inside the text), so the parts are
// joined once each.
export function sharedText(params: URLSearchParams): string {
  const parts: string[] = [];
  for (const name of ["title", "text", "url"]) {
    const value = params.get(name)?.trim();
    if (value && !parts.some((part) => part.includes(value))) parts.push(value);
  }
  return parts.join("\n").slice(0, MAX_INPUT);
}

// Kept for the tab only, until the signed-in home puts it in the capture box.
export const SHARED_KEY = "kooki.shared";
// The language the person last used kooki in, so "/", /start and /share open in it.
export const LOCALE_KEY = "kooki.locale";
