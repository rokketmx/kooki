"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { backend } from "@/lib/backend/browser";
import { displayName, focusOf, hasConsented, type Focus } from "@/lib/memory/profile";
import { useAccountBreakdown, useAccountTurn } from "../capture/account-turn";
import { Capture } from "../capture/Capture";
import { reportEvent, reportOpen } from "../capture/report-event";
import { LearnedCard } from "../learned/LearnedCard";
import { accountSource } from "../memory/source";
import { FogToggle } from "../today/FogToggle";
import { RestartCard } from "../today/RestartCard";
import { TodayCard } from "../today/TodayCard";
import { useSignedIn } from "./useSignedIn";

type Profile =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "ready"; name: string | null; focus: Focus[] };

// The signed-in shell: capture and the Now Card. Without both onboarding consents (B2, B6) for the
// current notice it sends the person to onboarding.
export function SignedInHome() {
  const t = useTranslations("AppHome");
  const tAuth = useTranslations("Auth");
  const router = useRouter();
  const signedIn = useSignedIn();
  const [profile, setProfile] = useState<Profile>({ status: "loading" });
  const send = useAccountTurn();
  const breakDown = useAccountBreakdown();
  // A new key reads the day card again after a turn ("I did the whites" takes the chore off it).
  const [round, setRound] = useState(0);
  const captureBox = useRef<HTMLTextAreaElement>(null);
  const reread = useCallback(() => setRound((n) => n + 1), []);
  // A new key reads the proposal card again once opening kooki worked out what it learned.
  const [learnedRound, setLearnedRound] = useState(0);
  // Once a capture is answered the Now Card has the one question on screen: the proposal steps aside.
  const [captured, setCaptured] = useState(false);

  // Read as the signed-in user: row level security returns only their own row.
  const loadProfile = useCallback(
    () =>
      // Promise.all also turns the PromiseLike query builders into promises a network failure can reject.
      Promise.all([
        backend().from("consents").select("adult_confirmed_at, sensitive_consent_at, privacy_version").maybeSingle(),
        backend().from("memory_docs").select("content").eq("doc", "profile_rules").maybeSingle(),
      ])
        .then(([consent, profile]) => {
          if (consent.error || profile.error) setProfile({ status: "unavailable" });
          else if (!hasConsented(consent.data)) router.replace("/app/onboarding");
          else {
            const content = profile.data?.content;
            setProfile({ status: "ready", name: displayName(content), focus: focusOf(content) });
          }
        })
        .catch(() => setProfile({ status: "unavailable" })),
    [router],
  );

  useEffect(() => {
    if (signedIn) void loadProfile();
  }, [signedIn, loadProfile]);

  // Opening kooki, once the person is in (the server keeps at most one an hour).
  const ready = profile.status === "ready";
  useEffect(() => {
    if (!ready) return;
    void reportOpen().then((learned) => {
      if (learned) setLearnedRound((n) => n + 1);
    });
  }, [ready]);

  // Leaves even if the backend can't be reached: the local session is dropped either way.
  async function logOut() {
    await backend()
      .auth.signOut()
      .catch(() => undefined);
    router.replace("/");
  }

  if (profile.status === "loading") return <p role="status">{tAuth("checking")}</p>;
  if (profile.status === "unavailable") {
    return (
      <div className="flex flex-col gap-6">
        <p role="status" className="text-lg">
          {tAuth("errors.unavailable")}
        </p>
        <button type="button" onClick={() => {
            setProfile({ status: "loading" });
            void loadProfile();
          }} className="self-start rounded-xl bg-foreground px-6 py-3 text-lg text-background">
          {t("retry")}
        </button>
        <button type="button" onClick={logOut} className="min-h-11 self-start py-2 text-lg underline">
          {t("logOut")}
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <p className="text-lg">{profile.name ? t("greeting", { name: profile.name }) : t("signedIn")}</p>
      <Capture
        inputRef={captureBox}
        focus={profile.focus}
        send={send}
        memory={accountSource}
        onAnswered={() => {
          setCaptured(true);
          setRound((n) => n + 1);
        }}
        onMemoryChanged={() => setRound((n) => n + 1)}
        onHintDismissed={(hint) => reportEvent({ type: "hint_dismissed", hint })}
        breakDown={breakDown}
      />
      {/* Under the box: it appears after a read and mustn't push the box down while the person types. */}
      <RestartCard source={accountSource} onDone={() => captureBox.current?.focus()} onArchived={reread} />
      {!captured && (
        <LearnedCard
          key={`learned-${learnedRound}`}
          source={accountSource}
          onChanged={reread}
          onDone={() => captureBox.current?.focus()}
        />
      )}
      <FogToggle key={`fog-${round}`} source={accountSource} onChanged={() => setRound((n) => n + 1)} />
      <TodayCard key={round} source={accountSource} />
      <nav aria-label={t("navLabel")} className="flex flex-col gap-3">
        <Link href="/app/memory" className="self-start rounded-xl border px-6 py-3 text-lg">
          {t("memory")}
        </Link>
        <Link href="/app/settings" className="min-h-11 self-start py-2 text-lg underline">
          {t("settings")}
        </Link>
      </nav>
      <button type="button" onClick={logOut} className="min-h-11 self-start py-2 text-lg underline">
        {t("logOut")}
      </button>
    </div>
  );
}
