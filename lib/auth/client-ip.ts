// The caller's address as the last proxy in front of the app saw it. The last X-Forwarded-For entry is the
// one our own edge appended; earlier entries come from the client and can be forged.
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  const last = forwarded?.split(",").at(-1)?.trim();
  return last || headers.get("x-real-ip") || "unknown";
}
