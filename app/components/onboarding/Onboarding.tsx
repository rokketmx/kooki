"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "@/i18n/navigation";
import { backend } from "@/lib/backend/browser";
import { DAY_START_HOURS, FOCUS, hasConsented, OVERWHELM, PRIVACY_VERSION, savedAnswers, type Focus, type Overwhelm, type SavedAnswers } from "@/lib/memory/profile";
import { useSignedIn } from "../auth/useSignedIn";
import { useCarried } from "../carried";
import { Checkbox, ConsentTerms } from "./ConsentTerms";
import { RenewConsent } from "./RenewConsent";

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

type Stage = { show: "loading" } | { show: "unavailable" } | { show: "renew" } | { show: "cards"; saved: SavedAnswers };

// A new account goes through the six cards. Someone who already did, and whose consent is for an older
// privacy notice, sees only the consent card (USER-FLOWS §4).
export function Onboarding() {
  const tAuth = useTranslations("Auth");
  const tSettings = useTranslations("Settings");
  const router = useRouter();
  const signedIn = useSignedIn();
  const [stage, setStage] = useState<Stage>({ show: "loading" });

  // Read as the signed-in user: row level security returns only their own rows.
  const load = useCallback(
    () =>
      Promise.all([
        backend().from("consents").select("adult_confirmed_at, sensitive_consent_at, privacy_version").maybeSingle(),
        backend().from("memory_docs").select("content").eq("doc", "profile_rules").maybeSingle(),
      ])
        .then(([consent, profile]) => {
          if (consent.error || profile.error) setStage({ show: "unavailable" });
          else if (!consent.data || !profile.data) setStage({ show: "cards", saved: savedAnswers(profile.data?.content) });
          else if (hasConsented(consent.data)) router.replace("/app");
          else setStage({ show: "renew" });
        })
        .catch(() => setStage({ show: "unavailable" })),
    [router],
  );

  useEffect(() => {
    if (signedIn) void load();
  }, [signedIn, load]);

  if (!signedIn || stage.show === "loading") return <p role="status">{tAuth("checking")}</p>;
  if (stage.show === "unavailable") {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="text-lg">
          {tAuth("errors.unavailable")}
        </p>
        <button type="button" onClick={() => void load()} className="self-start rounded-xl border px-6 py-3 text-lg">
          {tSettings("retry")}
        </button>
      </div>
    );
  }
  if (stage.show === "cards") return <Cards saved={stage.saved} />;
  return <RenewConsent onMissing={() => void load()} />;
}

// Six cards, one question each, a progress bar and big buttons. Every card can be skipped except B2
// (18+) and B6 (consent). Nothing is sent until the last card. `saved`: answers kept from an onboarding
// that didn't get to record the consent.
function Cards({ saved }: { saved: SavedAnswers }) {
  const t = useTranslations("Onboarding");
  const locale = useLocale();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answers>({ ...saved, adult: false, consent: false });
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  // The consent is given again: it's for the words the person has read.
  useCarried("onboarding", { step, answers: { ...answers, consent: false } }, (kept) => {
    setStep(kept.step);
    setAnswers(kept.answers);
  });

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
          privacy_version: PRIVACY_VERSION,
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
          locale,
        }),
      });
      if (response.ok) router.replace("/app");
      else if (response.status === 401) router.replace("/login");
      else if (response.status === 409) {
        // A newer notice came out with this page open: load it again to show that one.
        if ((await response.json()).error === "notice_changed") window.location.reload();
        else setNotice(t("errors.conflict"));
      } else setNotice(t("errors.unavailable"));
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
    body = <ConsentTerms accepted={answers.consent} onChange={(consent) => update({ consent })} />;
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
