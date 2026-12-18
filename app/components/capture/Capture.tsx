"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode, type Ref } from "react";
import { Link } from "@/i18n/navigation";
import { MAX_INPUT } from "@/lib/capture";
import type { DemoSample } from "@/lib/demo/scripted";
import type { Focus } from "@/lib/memory/profile";
import type { HintType } from "@/lib/hint-types";
import { recodePhoto } from "@/lib/photos/recode";
import type { Agenda, Deadline, Reply } from "@/lib/turn-result";
import { useCarried } from "../carried";
import { CompanionSays } from "../Companion";
import type { MemorySource } from "../memory/source";
import { FogHello } from "../today/FogHello";
import type { BreakDown } from "./Breakdown";
import { useDictation } from "./dictation";
import { NowCard } from "./NowCard";

type ErrorKey = "dailyCap" | "photoCap" | "unavailable" | "invalid" | "invalidPhoto" | "unreadable" | "unreadableKept";
// What a turn ends in, wherever it was sent (the account's /api/turn or the demo). "left": the page is
// going somewhere else (sign in again, finish onboarding). "queued": no connection, so it waits on this
// phone (outbox.ts).
export type TurnOutcome =
  | { status: "answered"; reply: Reply; deadlines: Deadline[]; agenda: Agenda; freeMinutes: number; unsaved: number; archived: number; ideas: boolean; kept: boolean }
  | { status: "parked"; parked: boolean; photoUnread: boolean }
  | { status: "queued" }
  | { status: "error"; key: ErrorKey }
  | { status: "left" };
// `hint`: the kind of question on screen when this was sent, so the account counts it as taken up.
// `firstStepOnly`: of the last "Make it smaller" steps, only the first was marked done.
// `shared`: the text came from another app through the share sheet (USER-FLOWS I5). `voice`: at least
// part of it was dictated.
export type SendTurn = (input: {
  text: string;
  photo?: string;
  sample?: DemoSample;
  hint?: HintType;
  firstStepOnly?: boolean;
  shared?: boolean;
  voice?: boolean;
}) => Promise<TurnOutcome>;
type Result = { status: "idle" } | { status: "sending" } | Exclude<TurnOutcome, { status: "left" }>;
type Photo = { base64: string; url: string; sample?: DemoSample };
type Props = {
  focus: readonly Focus[];
  send: SendTurn;
  // Where the Now Card confirms or drops a weekly event kooki proposed, and reviews the parked ideas.
  memory: Pick<MemorySource, "confirmWeekly" | "deleteItem" | "load" | "reviewIdea">;
  // The demo's sample photos, so nobody needs a camera to try it.
  samples?: readonly { sample: DemoSample; label: string; src: string }[];
  // Where "Archived" is: the account's "Mi memoria" page, or a section of the same page (the demo).
  archiveAnchor?: string;
  // `tookHint`: it answered the question on screen; `asks`: the new answer brings a question of its own.
  onAnswered?: (answer: { tookHint: boolean; asks: boolean }) => void;
  // After a weekly event was confirmed or dropped from the Now Card.
  onMemoryChanged?: () => void;
  // The person turned the question down ("Not now"); the account reports it, the demo doesn't.
  onHintDismissed?: (hint: HintType) => void;
  // A capture stayed on this phone, waiting for a connection.
  onQueued?: () => void;
  // "Hazlo más pequeño" on the Now Card's next action.
  breakDown?: BreakDown;
  // The text box, so the screen can bring focus to it (the restart's "Yes, one thing").
  inputRef?: Ref<HTMLTextAreaElement>;
  // Text shared from another app (USER-FLOWS I5): it waits in the box for the person's "Save".
  shared?: string;
  // Fog mode (USER-FLOWS I8): the Now Card keeps to the answer and its one action.
  fog?: boolean;
};

// One box for whatever is on the person's mind (flow C): text, typed or dictated, a photo or both. What they typed or
// chose stays in the box until kooki has it, so nothing is lost to a failed request. Focus stays in
// the box (the keyboard stays open for the next thought); the answer is announced through the live
// region.
export function Capture({ focus, send, memory, samples = [], archiveAnchor, onAnswered, onMemoryChanged, onHintDismissed, onQueued, breakDown, inputRef, shared, fog = false }: Props) {
  const t = useTranslations("Capture");
  const tc = useTranslations("Companion");
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [result, setResult] = useState<Result>({ status: "idle" });
  // A new Now Card (and its steps) for every answer.
  const [round, setRound] = useState(0);
  // Which of the current Now Card's steps are marked done.
  const stepsDone = useRef<readonly boolean[] | null>(null);
  const inputId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const photoButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  // A sample button goes away once its photo is in the box: focus moves to "Remove photo" instead of
  // getting lost.
  const focusRemove = useRef(false);
  const sending = result.status === "sending";
  // What was shared goes into the box once, and the turn says so until kooki has it.
  const [fromShare, setFromShare] = useState(false);
  const [sharedSeen, setSharedSeen] = useState<string | undefined>();
  if (shared !== sharedSeen) {
    setSharedSeen(shared);
    if (shared) {
      setText(shared.slice(0, MAX_INPUT));
      setFromShare(true);
    }
  }

  // What was dictated lands after what was already in the box, and waits for "Save" like anything else.
  const [fromVoice, setFromVoice] = useState(false);
  const beforeVoice = useRef("");
  const dictation = useDictation(useLocale(), (words) => {
    if (!words) return;
    setText([beforeVoice.current, words].filter(Boolean).join(" ").slice(0, MAX_INPUT));
    setFromVoice(true);
  });

  // Text on its way to kooki isn't handed over: it would come back as if it hadn't been sent.
  useCarried("capture", text && !sending ? { text, fromShare, fromVoice } : null, (kept) => {
    setText(kept.text);
    setFromShare(kept.fromShare);
    setFromVoice(kept.fromVoice);
  });

  function toggleDictation() {
    if (sending) return;
    if (dictation.listening) return dictation.stop();
    beforeVoice.current = text.trim();
    if (result.status === "error") setResult({ status: "idle" });
    dictation.start();
  }

  // Typing takes over from the microphone. An emptied box starts from scratch.
  function type(value: string) {
    dictation.cancel();
    setText(value);
    if (!value) setFromVoice(false);
  }

  function emptyText() {
    setText("");
    setFromShare(false);
    setFromVoice(false);
  }

  // The preview is a blob URL: let it go when it's replaced or the screen closes.
  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.url);
  }, [photo]);

  async function prepare(read: () => Promise<File>, sample?: DemoSample) {
    if (sending || preparing) return;
    setPreparing(true);
    let recoded: Photo | null = null;
    try {
      const file = await read();
      recoded = await recodePhoto(file);
    } catch {
      recoded = null;
    } finally {
      setPreparing(false);
    }
    // A photo that can't be opened leaves the previous one (if any) where it was, and says so.
    if (!recoded) return setResult({ status: "error", key: photo ? "unreadableKept" : "unreadable" });
    setPhoto({ ...recoded, sample });
    setResult({ status: "idle" });
    focusRemove.current = sample !== undefined;
  }

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void prepare(async () => file);
  }

  // A sample goes through the same canvas as any photo, so the server gets what a camera would send.
  function pickSample(sample: DemoSample, src: string) {
    void prepare(async () => {
      const response = await fetch(src);
      if (!response.ok) throw new Error(`sample ${response.status}`);
      return new File([await response.blob()], `${sample}.jpg`, { type: "image/jpeg" });
    }, sample);
  }

  useEffect(() => {
    if (!photo || !focusRemove.current) return;
    focusRemove.current = false;
    removeButton.current?.focus();
  }, [photo]);

  function removePhoto() {
    if (sending) return;
    setPhoto(null);
    photoButton.current?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const capture = text.trim();
    if ((!capture && !photo) || sending || preparing) return;
    dictation.cancel();
    const hint = result.status === "answered" ? result.reply.hint?.type : undefined;
    const done = stepsDone.current;
    const firstStepOnly = !!done && done[0] === true && !done.slice(1).some(Boolean);
    setResult({ status: "sending" });
    const outcome = await send({
      text: capture,
      ...(photo && { photo: photo.base64, sample: photo.sample }),
      ...(hint && { hint }),
      ...(firstStepOnly && { firstStepOnly }),
      ...(fromShare && { shared: true }),
      ...(fromVoice && { voice: true }),
    });
    if (outcome.status === "left") return;
    setResult(outcome);
    // Whatever kooki kept leaves the box; a photo it couldn't read stays, ready to try again.
    if (outcome.status === "answered") {
      setRound((n) => n + 1);
      stepsDone.current = null;
      emptyText();
      setPhoto(null);
      onAnswered?.({ tookHint: !!hint, asks: !!outcome.reply.question });
    }
    if (outcome.status === "parked" && outcome.parked) emptyText();
    if (outcome.status === "queued") {
      emptyText();
      onQueued?.();
    }
  }

  // The example in the box follows the first thing the person asked help with in onboarding (B3).
  const example = focus[0] ?? "default";

  return (
    <section aria-labelledby={`${inputId}-label`} className="flex flex-col gap-4">
      <form onSubmit={submit} className="group/box flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label id={`${inputId}-label`} htmlFor={inputId} className="text-xl font-semibold">
            {t("label")}
          </label>
          {fog && <FogHello />}
        </div>
        <textarea
          ref={inputRef}
          id={inputId}
          value={text}
          onChange={(event) => type(event.target.value)}
          maxLength={MAX_INPUT}
          rows={3}
          placeholder={t(`placeholder.${example}`)}
          className="min-h-24 rounded-xl border p-3 text-lg placeholder:text-foreground/70 group-has-data-fog-hello/box:h-20.5 group-has-data-fog-hello/box:min-h-20.5"
        />
        {text.length > MAX_INPUT - 200 && (
          <p className="text-base">{t("remaining", { count: MAX_INPUT - text.length })}</p>
        )}
        {photo && (
          <div className="flex items-center gap-3">
            {/* A blob preview of the re-encoded photo: next/image can't optimize it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt={t("photo.alt")} className="h-20 w-20 rounded-lg border object-cover" />
            <button ref={removeButton} type="button" onClick={removePhoto} aria-disabled={sending} className="min-h-11 py-2 text-lg underline">
              {t("photo.remove")}
            </button>
          </div>
        )}
        {samples.length > 0 && !photo && (
          <div className="flex flex-wrap gap-3">
            {samples.map(({ sample, label, src }) => (
              <button
                key={sample}
                type="button"
                onClick={() => pickSample(sample, src)}
                aria-disabled={sending || preparing}
                className="min-h-11 py-2 text-lg underline"
              >
                {label}
              </button>
            ))}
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
            className="rounded-xl bg-accent px-6 py-3 text-lg text-on-accent"
          >
            {sending ? t("sending") : t("send")}
          </button>
          {dictation.supported && (
            <button
              type="button"
              onClick={toggleDictation}
              aria-disabled={sending}
              className="rounded-xl border px-5 py-3 text-lg"
            >
              {t(dictation.listening ? "voice.stop" : "voice.start")}
            </button>
          )}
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
        {dictation.listening && <p className="text-lg">{t("voice.listening")}</p>}
        {!dictation.listening && dictation.notice && <p className="text-lg">{t(`voice.${dictation.notice}`)}</p>}
        {fromShare && result.status === "idle" && <p className="text-lg">{t("sharedNote")}</p>}
        {preparing && <p>{t("photo.preparing")}</p>}
        {result.status === "sending" && <p>{t(photo ? "readingPhoto" : "thinking")}</p>}
        {result.status === "answered" && (
          <>
            {result.kept && <CompanionSays mood="received" className="mb-3">{tc("kept")}</CompanionSays>}
            <NowCard
              key={round}
              breakDown={breakDown}
              onBreakdownProgress={(done) => {
                stepsDone.current = done;
              }}
              reply={result.reply}
              deadlines={result.deadlines}
              agenda={result.agenda}
              freeMinutes={result.freeMinutes}
              memory={memory}
              ideas={result.ideas}
              fog={fog}
              onMemoryChanged={onMemoryChanged}
              onDismissHint={() => {
                const hint = result.reply.hint;
                if (!hint) return;
                setResult({ ...result, reply: { ...result.reply, hint: null, question: null } });
                onHintDismissed?.(hint.type);
              }}
            />
            {result.unsaved > 0 && <p className="mt-3 text-base">{t("partlySaved")}</p>}
            {result.archived > 0 && (
              <p className="mt-3 text-base">
                {t.rich("archived", {
                  count: result.archived,
                  link: (chunks: ReactNode) =>
                    archiveAnchor ? (
                      <a href={`#${archiveAnchor}`} className="underline">
                        {chunks}
                      </a>
                    ) : (
                      <Link href="/app/memory" className="underline">
                        {chunks}
                      </Link>
                    ),
                })}
              </p>
            )}
          </>
        )}
        {/* The companion only shows next to something that really was kept. */}
        {result.status === "parked" &&
          (result.parked ? (
            <CompanionSays mood="received">{result.photoUnread ? t("photoUnreadTextParked") : t("parked")}</CompanionSays>
          ) : (
            <p className="text-lg">{t("photoUnread")}</p>
          ))}
        {result.status === "queued" && <CompanionSays mood="received">{t("queued")}</CompanionSays>}
        {result.status === "error" && <p className="text-lg">{t(`errors.${result.key}`)}</p>}
      </div>
    </section>
  );
}
