"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "@/i18n/navigation";
import { backend } from "@/lib/backend/browser";
import { DAY_START_HOURS, FOCUS, OVERWHELM, type Focus, type Overwhelm } from "@/lib/memory/profile";
import { useSignedIn } from "../auth/useSignedIn";
import { clearOutbox } from "../capture/outbox";
import { DailyPushSetting } from "../push/DailyPushSetting";
import { CaloriesSetting } from "./CaloriesSetting";

type Answers = { name: string; focus: Focus[]; dayStart: number | null; overwhelm: Overwhelm | null };
type State = { status: "loading" } | { status: "unavailable" } | { status: "ready"; answers: Answers; calories: boolean };

const PRIMARY = "rounded-xl bg-foreground px-6 py-3 text-lg text-background aria-busy:opacity-80";
const CHOICE = "rounded-xl border px-5 py-3 text-left text-lg aria-pressed:bg-foreground aria-pressed:text-background";

function answersFrom(content: unknown): Answers {
  const c = (typeof content === "object" && content !== null ? content : {}) as Record<string, unknown>;
  return {
    name: typeof c.display_name === "string" ? c.display_name : "",
    focus: Array.isArray(c.focus) ? (c.focus.filter((f) => (FOCUS as readonly unknown[]).includes(f)) as Focus[]) : [],
    dayStart: typeof c.day_start_hour === "number" ? c.day_start_hour : null,
    overwhelm: (OVERWHELM as readonly unknown[]).includes(c.overwhelm) ? (c.overwhelm as Overwhelm) : null,
  };
}

// USER-FLOWS F: change the onboarding answers, turn calorie estimates and the daily push on or off, and
// delete the account.
export function Settings() {
  const t = useTranslations("Settings");
  const tOnboarding = useTranslations("Onboarding");
  const tAuth = useTranslations("Auth");
  const router = useRouter();
  const signedIn = useSignedIn();
  const [state, setState] = useState<State>({ status: "loading" });
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      Promise.resolve(backend().from("memory_docs").select("content").eq("doc", "profile_rules").maybeSingle())
        .then(({ data, error }) => {
          if (error) setState({ status: "unavailable" });
          else if (!data) router.replace("/app/onboarding");
          else setState({ status: "ready", answers: answersFrom(data.content), calories: data.content?.nutrition_mode === "calories" });
        })
        .catch(() => setState({ status: "unavailable" })),
    [router],
  );

  useEffect(() => {
    if (signedIn) void load();
  }, [signedIn, load]);

  if (!signedIn || state.status === "loading") return <p role="status">{tAuth("checking")}</p>;
  if (state.status === "unavailable") {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="text-lg">
          {tAuth("errors.unavailable")}
        </p>
        <button type="button" onClick={() => void load()} className="self-start rounded-xl border px-6 py-3 text-lg">
          {t("retry")}
        </button>
      </div>
    );
  }

  const { answers, calories } = state;
  function update(patch: Partial<Answers>) {
    setNotice(null);
    setState({ status: "ready", calories, answers: { ...answers, ...patch } });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const name = answers.name.trim();
      const response = await fetch("/api/memory/profile_rules", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          display_name: name.length > 0 ? name : null,
          focus: answers.focus,
          day_start_hour: answers.dayStart,
          overwhelm: answers.overwhelm,
        }),
      });
      if (response.status === 401) return router.replace("/login");
      setNotice(t(response.ok ? "saved" : response.status === 409 ? "errors.conflict" : "errors.unavailable"));
    } catch {
      setNotice(t("errors.unavailable"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-10">
      <form onSubmit={save} className="flex flex-col gap-6">
        <label className="flex flex-col gap-1 text-lg">
          {tOnboarding("name.label")}
          <input
            name="name"
            value={answers.name}
            onChange={(event) => update({ name: event.target.value })}
            maxLength={30}
            autoComplete="nickname"
            className="rounded-xl border px-4 py-3"
          />
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-lg font-semibold">{tOnboarding("focus.title")}</legend>
          {FOCUS.map((option) => {
            const chosen = answers.focus.includes(option);
            return (
              <button
                key={option}
                type="button"
                aria-pressed={chosen}
                onClick={() => update({ focus: chosen ? answers.focus.filter((f) => f !== option) : [...answers.focus, option] })}
                className={CHOICE}
              >
                {tOnboarding(`focus.options.${option}`)}
              </button>
            );
          })}
        </fieldset>

        <fieldset className="grid grid-cols-3 gap-2">
          <legend className="mb-2 text-lg font-semibold">{tOnboarding("dayStart.title")}</legend>
          {[...DAY_START_HOURS, null].map((hour) => (
            <button
              key={hour ?? "varies"}
              type="button"
              aria-pressed={answers.dayStart === hour}
              onClick={() => update({ dayStart: hour })}
              className={`${CHOICE} text-center ${hour === null ? "col-span-3" : ""}`}
            >
              {hour === null ? tOnboarding("dayStart.varies") : tOnboarding("dayStart.hour", { hour })}
            </button>
          ))}
        </fieldset>

        {/* Tapping the chosen option again clears it, as skipping the card did. */}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-lg font-semibold">{tOnboarding("overwhelm.title")}</legend>
          {OVERWHELM.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={answers.overwhelm === option}
              onClick={() => update({ overwhelm: answers.overwhelm === option ? null : option })}
              className={CHOICE}
            >
              {tOnboarding(`overwhelm.options.${option}`)}
            </button>
          ))}
        </fieldset>

        <p role="status" aria-live="polite" className="min-h-6 text-base">
          {notice}
        </p>
        <button type="submit" aria-busy={busy} className={PRIMARY}>
          {t("save")}
        </button>
      </form>

      <CaloriesSetting initial={calories} />
      <DailyPushSetting />
      <DeleteAccount />
    </div>
  );
}

// The account and everything in it, after the person types the word the screen asks for.
function DeleteAccount() {
  const t = useTranslations("Settings");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const start = useRef<HTMLButtonElement>(null);
  const word = t("deleteAccount.word");

  // "Mejor no" leaves nothing typed behind and puts focus back where it was.
  function cancel() {
    setTyped("");
    setNotice(null);
    setOpen(false);
    requestAnimationFrame(() => start.current?.focus());
  }

  async function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (typed.trim().toUpperCase() !== word) return setNotice(t("deleteAccount.typeWord", { word }));
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/account", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirm: "delete-my-account" }),
      });
      if (response.status === 401) return router.replace("/login");
      if (!response.ok) return setNotice(t("errors.unavailable"));
      // Nothing of theirs stays on this phone either.
      clearOutbox();
      // The sessions are gone on the server; this drops the local one.
      await backend()
        .auth.signOut()
        .catch(() => undefined);
      router.replace("/");
    } catch {
      setNotice(t("errors.unavailable"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="delete-account" className="flex flex-col gap-4 border-t pt-6">
      <h2 id="delete-account" className="text-xl font-semibold">
        {t("deleteAccount.title")}
      </h2>
      <p className="text-lg">{t("deleteAccount.what")}</p>
      {!open ? (
        <button ref={start} type="button" onClick={() => setOpen(true)} className="self-start rounded-xl border px-6 py-3 text-lg">
          {t("deleteAccount.start")}
        </button>
      ) : (
        <form onSubmit={remove} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-lg">
            {t("deleteAccount.label", { word })}
            <input
              value={typed}
              onChange={(event) => {
                setNotice(null);
                setTyped(event.target.value);
              }}
              autoComplete="off"
              autoCapitalize="characters"
              autoFocus
              className="rounded-xl border px-4 py-3"
            />
          </label>
          <p role="status" aria-live="polite" className="min-h-6 text-base">
            {notice}
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="submit" aria-busy={busy} className="rounded-xl border px-6 py-3 text-lg font-semibold">
              {t("deleteAccount.confirm")}
            </button>
            <button type="button" onClick={cancel} className="min-h-11 py-2 text-lg underline">
              {t("deleteAccount.cancel")}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
