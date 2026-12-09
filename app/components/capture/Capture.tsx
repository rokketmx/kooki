"use client";

import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { MAX_INPUT } from "@/lib/capture";
import type { Focus } from "@/lib/memory/profile";
import type { Reply } from "@/lib/turn";
import { NowCard } from "./NowCard";

type Result =
  | { status: "idle" }
  | { status: "sending" }
  | { status: "answered"; reply: Reply; freeMinutes: number; unsaved: number; archived: number }
  | { status: "parked" }
  | { status: "error"; key: "dailyCap" | "unavailable" | "invalid" };

// One box for whatever is on the person's mind (flow C). The text stays in the box until kooki
// has it, so nothing typed is lost to a failed request. Focus stays in the box (the keyboard stays
// open for the next thought); the answer is announced through the live region.
export function Capture({ focus }: { focus: readonly Focus[] }) {
  const t = useTranslations("Capture");
  const router = useRouter();
  const [text, setText] = useState("");
  const [result, setResult] = useState<Result>({ status: "idle" });
  const inputId = useId();
  const sending = result.status === "sending";

  async function submit(event: FormEvent) {
    event.preventDefault();
    const capture = text.trim();
    if (!capture || sending) return;
    setResult({ status: "sending" });
    try {
      const response = await fetch("/api/turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: capture }),
      });
      if (response.status === 403) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        if (body.error === "consent_required") return router.replace("/app/onboarding");
      }
      // Session expired: sign in again (the text is lost only if they leave; the box keeps it until then).
      if (response.status === 401) return router.replace("/login");
      if (response.status === 429) return setResult({ status: "error", key: "dailyCap" });
      if (response.status === 400) return setResult({ status: "error", key: "invalid" });
      if (!response.ok) return setResult({ status: "error", key: "unavailable" });
      const body = (await response.json()) as
        | { mode: "ai"; reply: Reply; free_minutes: number; unsaved: number; archived: number }
        | { mode: "parked"; parked: boolean };
      if (body.mode === "parked") {
        if (!body.parked) return setResult({ status: "error", key: "unavailable" });
        setResult({ status: "parked" });
      } else {
        setResult({
          status: "answered",
          reply: body.reply,
          freeMinutes: body.free_minutes,
          unsaved: body.unsaved,
          archived: body.archived,
        });
      }
      setText("");
    } catch {
      setResult({ status: "error", key: "unavailable" });
    }
  }

  // The example in the box follows the first thing the person asked help with in onboarding (B3).
  const example = focus[0] ?? "default";

  return (
    <section aria-labelledby={`${inputId}-label`} className="flex flex-col gap-4">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label id={`${inputId}-label`} htmlFor={inputId} className="text-xl font-semibold">
          {t("label")}
        </label>
        <textarea
          id={inputId}
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={MAX_INPUT}
          rows={3}
          placeholder={t(`placeholder.${example}`)}
          className="min-h-24 rounded-xl border p-3 text-lg placeholder:text-foreground/70"
        />
        {text.length > MAX_INPUT - 200 && (
          <p className="text-base">{t("remaining", { count: MAX_INPUT - text.length })}</p>
        )}
        <button
          type="submit"
          aria-disabled={sending}
          className="self-start rounded-xl bg-foreground px-6 py-3 text-lg text-background"
        >
          {sending ? t("sending") : t("send")}
        </button>
      </form>

      <div aria-live="polite">
        {result.status === "sending" && <p>{t("thinking")}</p>}
        {result.status === "answered" && (
          <>
            <NowCard reply={result.reply} freeMinutes={result.freeMinutes} />
            {result.unsaved > 0 && <p className="mt-3 text-base">{t("partlySaved")}</p>}
            {result.archived > 0 && (
              <p className="mt-3 text-base">
                {t.rich("archived", {
                  count: result.archived,
                  link: (chunks) => (
                    <Link href="/app/memory" className="underline">
                      {chunks}
                    </Link>
                  ),
                })}
              </p>
            )}
          </>
        )}
        {result.status === "parked" && <p className="text-lg">{t("parked")}</p>}
        {result.status === "error" && <p className="text-lg">{t(`errors.${result.key}`)}</p>}
      </div>
    </section>
  );
}
