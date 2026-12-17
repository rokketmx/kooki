"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { backend } from "@/lib/backend/browser";
import { SHARED_KEY } from "@/lib/shared-text";
import { displayName, focusOf, hasConsented, type Focus } from "@/lib/memory/profile";
import { useAccountBreakdown, useAccountTurn } from "../capture/account-turn";
import { Capture } from "../capture/Capture";
import { clearOutbox, knownAccount, rememberAccount, waitingFor } from "../capture/outbox";
import { clearSteps } from "../capture/Breakdown";
import { reportEvent, reportOpen } from "../capture/report-event";
import { WaitingCaptures } from "../capture/WaitingCaptures";
import { InstallApp } from "../install/InstallApp";
import { LearnedCard } from "../learned/LearnedCard";
import { PushOffer } from "../push/PushOffer";
import { accountSource } from "../memory/source";
import { FogHello } from "../today/FogHello";
import { FogToggle } from "../today/FogToggle";
import { NextCard } from "../today/NextCard";
import { RestartCard } from "../today/RestartCard";
import { SchoolAsk } from "../today/SchoolAsk";
import { TodayCard } from "../today/TodayCard";
import { useSignedIn } from "./useSignedIn";

type Profile =
  | { status: "loading" }
  // `userId`: whose phone this is, when they've been in before. Their box works without a connection.
  | { status: "unavailable"; userId: string | null }
  | { status: "ready"; userId: string; name: string | null; focus: Focus[] };

// How the installed app was opened (/start, /share): takes the shared text and the address's flags once.
async function openedWith(): Promise<{ text: string | null; focus: boolean }> {
  const text = sessionStorage.getItem(SHARED_KEY);
  sessionStorage.removeItem(SHARED_KEY);
  const params = new URLSearchParams(window.location.search);
  if (params.get("from") === "push") reportEvent({ type: "push_opened" });
  if (params.size > 0) window.history.replaceState(null, "", window.location.pathname);
  return { text, focus: !!text || params.get("capture") === "1" };
}

// The signed-in shell: capture and the Now Card. When the backend can't be reached, only the box, whose
// text waits on this phone (USER-FLOWS §12). Without both onboarding consents (B2, B6) for the
// current notice it sends the person to onboarding.
export function SignedInHome() {
  const t = useTranslations("AppHome");
  const tAuth = useTranslations("Auth");
  const router = useRouter();
  const signedIn = useSignedIn();
  const [profile, setProfile] = useState<Profile>({ status: "loading" });
  const userId = profile.status === "loading" ? null : profile.userId;
  const send = useAccountTurn(userId);
  const breakDown = useAccountBreakdown();
  // A new key reads the day card again after a turn ("I did the whites" takes the chore off it).
  const [round, setRound] = useState(0);
  const captureBox = useRef<HTMLTextAreaElement>(null);
  const reread = useCallback(() => setRound((n) => n + 1), []);
  // A new key reads the proposal card again once opening kooki worked out what it learned.
  const [learnedRound, setLearnedRound] = useState(0);
  // Once a capture is answered the Now Card has the one question on screen: the proposal steps aside.
  const [captured, setCaptured] = useState(false);
  // Installing kooki is offered after an answer that asks nothing, not right after another offer, and never
  // in fog mode (E5).
  const [asked, setAsked] = useState(false);
  const [fog, setFog] = useState<boolean | null>(null);
  // Under the box, one card at a time: the restart first, then a learning, then installing.
  const [restartShown, setRestartShown] = useState(false);
  // Text shared from another app (/share, USER-FLOWS I5), waiting in the box.
  const [shared, setShared] = useState<string | undefined>();
  // The daily push is offered once, right after the person took a question up (E3).
  const [offerPush, setOfferPush] = useState(false);
  // The school schedule is asked for once, after a capture (I1).
  const [askSchool, setAskSchool] = useState(false);
  const skipSchool = useCallback(() => setAskSchool(false), []);
  // Each capture is another chance to send the ones waiting on this phone.
  const [attempt, setAttempt] = useState(0);
  // Logging out with captures still waiting asks first: they'd be gone.
  const [leaving, setLeaving] = useState(false);

  // Read as the signed-in user: row level security returns only their own row.
  const loadProfile = useCallback(
    () =>
      // Promise.all also turns the PromiseLike query builders into promises a network failure can reject.
      Promise.all([
        backend().from("consents").select("user_id, adult_confirmed_at, sensitive_consent_at, privacy_version").maybeSingle(),
        backend().from("memory_docs").select("content").eq("doc", "profile_rules").maybeSingle(),
      ])
        .then(([consent, profile]) => {
          if (consent.error || profile.error) setProfile({ status: "unavailable", userId: knownAccount() });
          else if (!hasConsented(consent.data)) router.replace("/app/onboarding");
          else {
            const content = profile.data?.content;
            const userId = String(consent.data?.user_id);
            rememberAccount(userId);
            setProfile({ status: "ready", userId, name: displayName(content), focus: focusOf(content) });
          }
        })
        .catch(() => setProfile({ status: "unavailable", userId: knownAccount() })),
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

  // Back online: the rest of the screen comes in around the box, with whatever is written in it.
  const unreachable = profile.status === "unavailable";
  useEffect(() => {
    if (!unreachable) return;
    const online = () => void loadProfile();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [unreachable, loadProfile]);

  // What the installed app opened with: shared text, the capture shortcut (?capture=1) or the daily
  // push (?from=push). Read once the box is there, then taken off the address.
  const hasBox = userId !== null;
  useEffect(() => {
    if (!hasBox) return;
    void openedWith().then(({ text, focus }) => {
      if (text) setShared(text);
      if (focus) captureBox.current?.focus();
    });
  }, [hasBox]);

  // Leaves even if the backend can't be reached: the local session is dropped either way, and so is
  // whatever was waiting on this phone.
  async function logOut() {
    if (userId && !leaving && waitingFor(userId).length > 0) return setLeaving(true);
    clearOutbox();
    clearSteps();
    await backend()
      .auth.signOut()
      .catch(() => undefined);
    router.replace("/");
  }

  if (profile.status === "loading") return <p role="status">{tAuth("checking")}</p>;
  if (profile.status === "unavailable" && !profile.userId) {
    return (
      <div className="flex flex-col gap-6">
        <p role="status" className="text-lg">
          {tAuth("errors.unavailable")}
        </p>
        <button type="button" onClick={() => {
            setProfile({ status: "loading" });
            void loadProfile();
          }} className="self-start rounded-xl bg-accent px-6 py-3 text-lg text-on-accent">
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
      {ready ? (
        <p className="text-lg">{profile.name ? t("greeting", { name: profile.name }) : t("signedIn")}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <p role="status" className="text-lg">
            {t("offline")}
          </p>
          <button type="button" onClick={() => void loadProfile()} className="min-h-11 self-start py-2 text-lg underline">
            {t("retry")}
          </button>
        </div>
      )}
      <Capture
        inputRef={captureBox}
        focus={ready ? profile.focus : []}
        send={send}
        memory={accountSource}
        shared={shared}
        onAnswered={({ tookHint, asks }) => {
          if (tookHint && !asks) setOfferPush(true);
          // One question at a time: not next to the answer's own, nor next to the push offer.
          setAskSchool(!asks && !tookHint && !offerPush && ready && profile.focus.includes("kids_school"));
          setCaptured(true);
          setAsked(asks);
          setRound((n) => n + 1);
          setAttempt((n) => n + 1);
        }}
        onQueued={() => setAttempt((n) => n + 1)}
        onMemoryChanged={() => setRound((n) => n + 1)}
        onHintDismissed={(hint) => reportEvent({ type: "hint_dismissed", hint })}
        breakDown={breakDown}
        fog={fog === true}
      />
      {/* Under the box, so in fog the box and its button stay on the first screen of a small phone. */}
      {fog === true && <FogHello />}
      {userId && <WaitingCaptures userId={userId} canSend={ready} attempt={attempt} onSent={reread} />}
      {/* Right under the answer that brought it; announced when it appears, without taking focus. */}
      <div aria-live="polite" className="empty:hidden">
        {offerPush && fog !== true && (
          <PushOffer
            onDone={() => {
              setOfferPush(false);
              setAsked(true);
              captureBox.current?.focus();
            }}
          />
        )}
        {askSchool && fog !== true && (
          <SchoolAsk
            source={accountSource}
            onSkip={skipSchool}
            onDone={() => {
              setAskSchool(false);
              setAsked(true);
              captureBox.current?.focus();
            }}
          />
        )}
      </div>
      {/* Under the box: it appears after a read and mustn't push the box down while the person types. */}
      {/* Fog mode shrinks the screen to the box, its answer, the switch and the minimum of the day. */}
      {ready && fog === false && (
        <RestartCard source={accountSource} onDone={() => captureBox.current?.focus()} onArchived={reread} onShown={setRestartShown} />
      )}
      {/* What to pick up, on opening: once a capture is answered, its Now Card has the one action. */}
      {ready && fog !== null && !captured && !restartShown && <NextCard source={accountSource} breakDown={breakDown} fog={fog} onChanged={reread} />}
      {ready && !captured && !restartShown && (
        <LearnedCard
          key={`learned-${learnedRound}`}
          source={accountSource}
          onChanged={reread}
          onDone={() => captureBox.current?.focus()}
        />
      )}
      {ready && captured && !asked && !offerPush && !askSchool && !restartShown && fog === false && <InstallApp place="home" />}
      {ready && <FogToggle key={`fog-${round}`} source={accountSource} onChanged={() => setRound((n) => n + 1)} onRead={setFog} />}
      {ready && <TodayCard key={round} source={accountSource} />}
      <nav aria-label={t("navLabel")} className="flex flex-col gap-3">
        <Link href="/app/memory" className="self-start rounded-xl border px-6 py-3 text-lg">
          {t("memory")}
        </Link>
        <Link href="/app/settings" className="min-h-11 self-start py-2 text-lg underline">
          {t("settings")}
        </Link>
      </nav>
      {leaving ? (
        <section aria-label={t("logOut")} className="flex flex-col gap-3 rounded-2xl border p-5">
          <p className="text-lg">{t("leaving.what")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" autoFocus onClick={() => setLeaving(false)} className="rounded-xl bg-accent px-5 py-3 text-lg text-on-accent">
              {t("leaving.stay")}
            </button>
            <button type="button" onClick={logOut} className="min-h-11 py-2 text-lg underline">
              {t("leaving.go")}
            </button>
          </div>
        </section>
      ) : (
        <button type="button" onClick={logOut} className="min-h-11 self-start py-2 text-lg underline">
          {t("logOut")}
        </button>
      )}
    </div>
  );
}
