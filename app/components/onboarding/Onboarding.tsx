"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { DAY_START_HOURS, FOCUS, OVERWHELM, type Focus, type Overwhelm } from "@/lib/memory/profile";
import { useSignedIn } from "../auth/useSignedIn";

type Answers = {
  name: string;
  adult: boolean;
  focus: Focus[];
  // "varies" and a skipped card are both sent as null; kept apart so the chosen button shows as pressed.
  dayStart: number | "varies" | null;
  overwhelm: Overwhelm | null;
  consent: boolean;
};

const TOTAL = 6;
const PRIMARY = "rounded-xl bg-foreground px-6 py-3 text-lg text-background aria-busy:opacity-80";
const SECONDARY = "rounded-xl border px-6 py-3 text-lg";
const CHOICE = "rounded-xl border px-5 py-3 text-left text-lg aria-pressed:bg-foreground aria-pressed:text-background";

// USER-FLOWS §4: six cards, one question each, a progress bar and big buttons. Every card can be
// skipped except B2 (18+) and B6 (consent). Nothing is sent until the last card.
export function Onboarding() {
  const t = useTranslations("Onboarding");
  const tAuth = useTranslations("Auth");
  const locale = useLocale();
  const router = useRouter();
  const signedIn = useSignedIn();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answers>({
    name: "",
    adult: false,
    focus: [],
    dayStart: null,
    overwhelm: null,
    consent: false,
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  // Each new card moves focus to its question, so a screen reader announces it.
  useEffect(() => {
    if (step > 0) heading.current?.focus();
  }, [step]);

  function go(next: number) {
    setNotice(null);
    setStep(next);
  }

  function update(patch: Partial<Answers>) {
    setNotice(null);
    setAnswers((current) => ({ ...current, ...patch }));
  }

  async function finish() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const name = answers.name.trim();
      const response = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          display_name: name.length > 0 ? name : null,
          adult_confirmed: answers.adult,
          focus: answers.focus,
          day_start_hour: typeof answers.dayStart === "number" ? answers.dayStart : null,
          overwhelm: answers.overwhelm,
          sensitive_consent: answers.consent,
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
          locale,
        }),
      });
      if (response.ok) router.replace("/app");
      else if (response.status === 401) router.replace("/login");
      else setNotice(t(response.status === 409 ? "errors.conflict" : "errors.unavailable"));
    } catch {
      setNotice(t("errors.unavailable"));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 1 && !answers.adult) return setNotice(t("adult.needed"));
    if (step === TOTAL - 1) {
      if (!answers.consent) return setNotice(t("consent.needed"));
      return void finish();
    }
    go(step + 1);
  }

  if (!signedIn) return <p role="status">{tAuth("checking")}</p>;

  const skippable = step !== 1 && step !== TOTAL - 1;
  const titles = ["name.title", "adult.title", "focus.title", "dayStart.title", "overwhelm.title", "consent.title"] as const;

  let body: ReactNode;
  if (step === 0) {
    body = (
      <label className="flex flex-col gap-1 text-lg">
        {t("name.label")}
        <input
          name="name"
          value={answers.name}
          onChange={(event) => update({ name: event.target.value })}
          maxLength={30}
          autoComplete="nickname"
          aria-describedby="name-hint"
          className="rounded-xl border px-4 py-3"
        />
        <span id="name-hint" className="text-base">
          {t("name.hint")}
        </span>
      </label>
    );
  } else if (step === 1) {
    body = (
      <>
        <p className="text-lg">{t("adult.why")}</p>
        <Checkbox checked={answers.adult} onChange={(adult) => update({ adult })} label={t("adult.label")} />
      </>
    );
  } else if (step === 2) {
    body = (
      <>
        <p className="text-lg">{t("focus.hint")}</p>
        <div className="flex flex-col gap-2">
          {FOCUS.map((option) => {
            const chosen = answers.focus.includes(option);
            return (
              <button
                key={option}
                type="button"
                aria-pressed={chosen}
                onClick={() =>
                  update({ focus: chosen ? answers.focus.filter((f) => f !== option) : [...answers.focus, option] })
                }
                className={CHOICE}
              >
                {t(`focus.options.${option}`)}
              </button>
            );
          })}
        </div>
      </>
    );
  } else if (step === 3) {
    // One tap answers and moves on.
    body = (
      <div className="grid grid-cols-3 gap-2">
        {[...DAY_START_HOURS, "varies" as const].map((hour) => (
          <button
            key={hour}
            type="button"
            aria-pressed={answers.dayStart === hour}
            onClick={() => {
              update({ dayStart: hour });
              go(step + 1);
            }}
            className={`${CHOICE} text-center ${hour === "varies" ? "col-span-3" : ""}`}
          >
            {hour === "varies" ? t("dayStart.varies") : t("dayStart.hour", { hour })}
          </button>
        ))}
      </div>
    );
  } else if (step === 4) {
    body = (
      <div className="flex flex-col gap-2">
        {OVERWHELM.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={answers.overwhelm === option}
            onClick={() => {
              update({ overwhelm: option });
              go(step + 1);
            }}
            className={CHOICE}
          >
            {t(`overwhelm.options.${option}`)}
          </button>
        ))}
      </div>
    );
  } else {
    body = (
      <>
        <ul className="flex list-disc flex-col gap-1 pl-6 text-lg">
          <li>{t("consent.line1")}</li>
          <li>{t("consent.line2")}</li>
          <li>{t("consent.line3")}</li>
          <li>{t("consent.line4")}</li>
        </ul>
        {/* A new tab, so the answers on this page aren't lost. */}
        <Link href="/privacy" target="_blank" rel="noopener" className="inline-block min-h-11 py-2 text-lg underline">
          {t("consent.privacyLink")}
          <span className="sr-only"> {t("consent.newTab")}</span>
        </Link>
        <Checkbox checked={answers.consent} onChange={(consent) => update({ consent })} label={t("consent.label")} />
      </>
    );
  }

  // Cards 4 and 5 answer with one tap, so their only buttons are Back and Skip.
  const oneTap = step === 3 || step === 4;

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      {/* Visual only: the step text below says the same for screen readers. */}
      <div aria-hidden className="h-2 w-full overflow-hidden rounded-full border">
        <div className="h-full bg-foreground transition-[width] motion-reduce:transition-none" style={{ width: `${((step + 1) / TOTAL) * 100}%` }} />
      </div>
      <p className="text-base">{t("progress", { step: step + 1, total: TOTAL })}</p>
      <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">
        {t(titles[step])}
      </h1>
      {body}
      <p role="status" aria-live="polite" className="min-h-6 text-base">
        {notice}
      </p>
      <div className="flex flex-col gap-3">
        {!oneTap && (
          <button type="submit" aria-busy={busy} className={PRIMARY}>
            {step === TOTAL - 1 ? t("consent.submit") : t("next")}
          </button>
        )}
        {skippable && (
          <button
            type="button"
            onClick={() => {
              if (step === 2) update({ focus: [] });
              if (step === 3) update({ dayStart: null });
              if (step === 4) update({ overwhelm: null });
              if (step === 0) update({ name: "" });
              go(step + 1);
            }}
            className={SECONDARY}
          >
            {t("skip")}
          </button>
        )}
        {step > 0 && (
          <button type="button" onClick={() => go(step - 1)} className="min-h-11 self-start py-2 text-lg underline">
            {t("back")}
          </button>
        )}
      </div>
    </form>
  );
}

function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <label className="flex items-start gap-3 rounded-xl border px-4 py-3 text-lg">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 size-6 shrink-0"
      />
      {label}
    </label>
  );
}
