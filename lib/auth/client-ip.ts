// Amplify puts 4 proxies in front of the app (measured on preview, 2026-12-09). Each one appends the
// address it saw to X-Forwarded-For, so the entry 4 from the end is the one the first proxy wrote: the
// caller's address. Anything to its left came from the client and can be forged.
// A shorter header can't have come through Amplify. Locally (no proxy) the first entry, then
// x-real-ip, stands in; in production such a request is counted as "unknown", one shared bucket, so
// forging the header can't buy fresh sign-up slots.
const AMPLIFY_PROXY_HOPS = 4;

export function clientIp(headers: Headers, behindAmplify = process.env.NODE_ENV === "production"): string {
  const entries = headers.get("x-forwarded-for")?.split(",").map((entry) => entry.trim()) ?? [];
  if (entries.length >= AMPLIFY_PROXY_HOPS) return entries.at(-AMPLIFY_PROXY_HOPS) || "unknown";
  if (behindAmplify) return "unknown";
  return entries[0] || headers.get("x-real-ip") || "unknown";
}
