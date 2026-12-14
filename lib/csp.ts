// The Content-Security-Policy of every response (next.config.ts). Pages are static, so there's no
// per-request nonce: Next's inline scripts need 'unsafe-inline' (DECISIONS, H4). What the policy does
// hold: scripts only from kooki and Turnstile, data only to kooki and its own backend, no plugins, no
// framing, no <base> tricks and no forms that post elsewhere.
const TURNSTILE = "https://challenges.cloudflare.com";

export function contentSecurityPolicy({ backendUrl, dev }: { backendUrl?: string; dev: boolean }): string {
  const backend = backendUrl ? [new URL(backendUrl).origin] : [];
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // The dev server evaluates code for its error overlay and hot reload.
    "script-src": ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : []), TURNSTILE],
    "style-src": ["'self'", "'unsafe-inline'"],
    // blob: is the preview of the photo about to be saved.
    "img-src": ["'self'", "blob:", "data:"],
    "connect-src": ["'self'", ...backend, ...(dev ? ["ws://localhost:*"] : [])],
    "frame-src": [TURNSTILE],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");
}
