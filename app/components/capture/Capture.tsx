"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { MAX_INPUT } from "@/lib/capture";
import type { Focus } from "@/lib/memory/profile";
import { recodePhoto } from "@/lib/photos/recode";
import type { Deadline, Reply } from "@/lib/turn";
import { NowCard } from "./NowCard";

type ErrorKey = "dailyCap" | "photoCap" | "unavailable" | "invalid" | "invalidPhoto" | "unreadable" | "unreadableKept";
type Result =
  | { status: "idle" }
  | { status: "sending" }
  | { status: "answered"; reply: Reply; deadlines: Deadline[]; freeMinutes: number; unsaved: number; archived: number }
  | { status: "parked"; parked: boolean; photoUnread: boolean }
  | { status: "error"; key: ErrorKey };
type Photo = { base64: string; url: string };

// One box for whatever is on the person's mind (flow C): text, a photo or both. What they typed or
// chose stays in the box until kooki has it, so nothing is lost to a failed request. Focus stays in
// the box (the keyboard stays open for the next thought); the answer is announced through the live
// region.
export function Capture({ focus }: { focus: readonly Focus[] }) {
  const t = useTranslations("Capture");
  const router = useRouter();
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [result, setResult] = useState<Result>({ status: "idle" });
  const inputId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const photoButton = useRef<HTMLButtonElement>(null);
  const sending = result.status === "sending";

  // The preview is a blob URL: let it go when it's replaced or the screen closes.
  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.url);
  }, [photo]);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || sending || preparing) return;
    setPreparing(true);
    let recoded: Photo | null = null;
    try {
      recoded = await recodePhoto(file);
    } catch {
      recoded = null;
    } finally {
      setPreparing(false);
    }
    // A photo that can't be opened leaves the previous one (if any) where it was, and says so.
    if (!recoded) return setResult({ status: "error", key: photo ? "unreadableKept" : "unreadable" });
    setPhoto(recoded);
    setResult({ status: "idle" });
  }

  function removePhoto() {
    if (sending) return;
    setPhoto(null);
    photoButton.current?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const capture = text.trim();
    if ((!capture && !photo) || sending || preparing) return;
    setResult({ status: "sending" });
    try {
      const response = await fetch("/api/turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: capture, ...(photo && { photo: photo.base64 }) }),
      });
      const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (response.status === 403 && body.error === "consent_required") return router.replace("/app/onboarding");
      // Session expired: sign in again (the text is lost only if they leave; the box keeps it until then).
      if (response.status === 401) return router.replace("/login");
      if (response.status === 429) return setResult({ status: "error", key: body.error === "photo_cap" ? "photoCap" : "dailyCap" });
      if (response.status === 400) return setResult({ status: "error", key: body.error === "invalid_photo" ? "invalidPhoto" : "invalid" });
      if (!response.ok) return setResult({ status: "error", key: "unavailable" });
      if (body.mode === "parked") {
        const parked = body.parked === true;
        const photoUnread = body.photo_unread === true;
        // Nothing kept anywhere: leave the box as it is.
        if (!parked && !photoUnread) return setResult({ status: "error", key: "unavailable" });
        if (parked) setText("");
        // A photo the model couldn't read stays in the box, ready to try again.
        return setResult({ status: "parked", parked, photoUnread });
      }
      setResult({
        status: "answered",
        reply: body.reply as Reply,
        deadlines: (body.deadlines as Deadline[] | undefined) ?? [],
        freeMinutes: body.free_minutes as number,
        unsaved: body.unsaved as number,
        archived: body.archived as number,
      });
      setText("");
      setPhoto(null);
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
        {photo && (
          <div className="flex items-center gap-3">
            {/* A blob preview of the re-encoded photo: next/image can't optimize it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt={t("photo.alt")} className="h-20 w-20 rounded-lg border object-cover" />
            <button type="button" onClick={removePhoto} aria-disabled={sending} className="min-h-11 py-2 text-lg underline">
              {t("photo.remove")}
            </button>
          </div>
        )}
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          onChange={(event) => void choose(event)}
          hidden
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            aria-disabled={sending || preparing}
            className="rounded-xl bg-foreground px-6 py-3 text-lg text-background"
          >
            {sending ? t("sending") : t("send")}
          </button>
          <button
            ref={photoButton}
            type="button"
            onClick={() => {
              if (!sending && !preparing) fileInput.current?.click();
            }}
            aria-disabled={sending || preparing}
            aria-busy={preparing}
            className="rounded-xl border px-5 py-3 text-lg"
          >
            {photo ? t("photo.change") : t("photo.add")}
          </button>
        </div>
      </form>

      <div aria-live="polite">
        {preparing && <p>{t("photo.preparing")}</p>}
        {result.status === "sending" && <p>{t(photo ? "readingPhoto" : "thinking")}</p>}
        {result.status === "answered" && (
          <>
            <NowCard reply={result.reply} deadlines={result.deadlines} freeMinutes={result.freeMinutes} />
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
        {result.status === "parked" && (
          <p className="text-lg">
            {result.photoUnread ? t(result.parked ? "photoUnreadTextParked" : "photoUnread") : t("parked")}
          </p>
        )}
        {result.status === "error" && <p className="text-lg">{t(`errors.${result.key}`)}</p>}
      </div>
    </section>
  );
}
