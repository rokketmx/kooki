"use client";

import { useEffect, useRef } from "react";

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      language: string;
      appearance: "interaction-only";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let scriptLoad: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
  scriptLoad ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile")));
    script.onerror = () => {
      scriptLoad = undefined;
      reject(new Error("turnstile"));
    };
    document.head.append(script);
  });
  return scriptLoad;
}

// Cloudflare Turnstile, invisible unless Cloudflare needs an interaction. Reports a token (null when it expires)
// and calls onError when the widget or its script fails, so the form can say so instead of waiting forever.
export function Turnstile({
  locale,
  onToken,
  onError,
}: {
  locale: string;
  onToken: (token: string | null) => void;
  onError: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const report = useRef(onToken);
  const fail = useRef(onError);
  useEffect(() => {
    report.current = onToken;
    fail.current = onError;
  }, [onToken, onError]);

  useEffect(() => {
    let widgetId: string | undefined;
    let cancelled = false;
    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !container.current) return;
        widgetId = turnstile.render(container.current, {
          sitekey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "",
          language: locale,
          appearance: "interaction-only",
          callback: (token) => report.current(token),
          "expired-callback": () => report.current(null),
          "error-callback": () => {
            report.current(null);
            fail.current();
          },
        });
      })
      .catch(() => {
        report.current(null);
        fail.current();
      });
    return () => {
      cancelled = true;
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [locale]);

  return <div ref={container} />;
}
