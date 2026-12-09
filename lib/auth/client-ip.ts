// Amplify puts 4 proxies in front of the app (measured on preview, 2026-12-09). Each one appends the
// address it saw to X-Forwarded-For, so the entry 4 from the end is the one the first proxy wrote: the
// caller's address. Anything to its left came from the client and can be forged. Locally there is no
// proxy and the header is short or missing, so the first entry, then x-real-ip, stands in.
const AMPLIFY_PROXY_HOPS = 4;

export function clientIp(headers: Headers): string {
  const entries = headers.get("x-forwarded-for")?.split(",").map((entry) => entry.trim()) ?? [];
  const fromProxy = entries.length >= AMPLIFY_PROXY_HOPS ? entries.at(-AMPLIFY_PROXY_HOPS) : entries[0];
  return fromProxy || headers.get("x-real-ip") || "unknown";
}
