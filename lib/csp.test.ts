import { describe, expect, it } from "vitest";
import { contentSecurityPolicy } from "./csp";

const directive = (policy: string, name: string) => policy.split("; ").find((part) => part.startsWith(`${name} `))?.split(" ").slice(1);

describe("contentSecurityPolicy", () => {
  const policy = contentSecurityPolicy({ backendUrl: "https://abc.backend.example/some/path", dev: false });

  it("lets pages talk only to kooki and its backend's origin", () => {
    expect(directive(policy, "connect-src")).toEqual(["'self'", "https://abc.backend.example"]);
    expect(directive(contentSecurityPolicy({ dev: false }), "connect-src")).toEqual(["'self'"]);
  });

  it("runs scripts and frames only from kooki and Turnstile, and never eval in a deployment", () => {
    expect(directive(policy, "script-src")).toEqual(["'self'", "'unsafe-inline'", "https://challenges.cloudflare.com"]);
    expect(directive(policy, "frame-src")).toEqual(["https://challenges.cloudflare.com"]);
    expect(policy).not.toContain("unsafe-eval");
    expect(contentSecurityPolicy({ dev: true })).toContain("'unsafe-eval'");
  });

  it("can't be framed, and allows the photo preview, the service worker and the manifest", () => {
    expect(directive(policy, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(policy, "object-src")).toEqual(["'none'"]);
    expect(directive(policy, "img-src")).toContain("blob:");
    expect(directive(policy, "worker-src")).toEqual(["'self'"]);
    expect(directive(policy, "manifest-src")).toEqual(["'self'"]);
  });
});
