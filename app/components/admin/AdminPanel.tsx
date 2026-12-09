"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { backend } from "@/lib/backend/browser";
import { useSignedIn } from "../auth/useSignedIn";

type Metrics = {
  users_total: number;
  onboarded: number;
  active_7d: number;
  signups_by_day: { day: string; count: number }[];
  turns_today: number;
  turns_cap: number | null;
  demo_turns_today: number;
  demo_turns_cap: number | null;
  demo_sessions_today: number;
  photos_stored: number;
};
type State = { status: "loading" } | { status: "not_admin" } | { status: "unavailable" } | { status: "ready"; metrics: Metrics };

const PLAN_USAGE_URL = "https://console.aws.amazon.com/amplify/home?region=us-east-2";

// USER-FLOWS H: aggregates and account management only. The numbers come from admin_metrics(), which
// checks app_admins and returns counts; nothing here can read anyone's memory.
export function AdminPanel() {
  const t = useTranslations("Admin");
  const tAuth = useTranslations("Auth");
  const format = useFormatter();
  const signedIn = useSignedIn();
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(
    () =>
      Promise.resolve(backend().from("app_admins").select("user_id").maybeSingle())
        .then(async (me) => {
          if (me.error) return setState({ status: "unavailable" });
          if (!me.data) return setState({ status: "not_admin" });
          const { data, error } = await Promise.resolve(backend().rpc("admin_metrics"));
          setState(error ? { status: "unavailable" } : { status: "ready", metrics: data as Metrics });
        })
        .catch(() => setState({ status: "unavailable" })),
    [],
  );

  useEffect(() => {
    if (signedIn) void load();
  }, [signedIn, load]);

  if (!signedIn || state.status === "loading") return <p role="status">{tAuth("checking")}</p>;
  if (state.status === "not_admin") return <p className="text-lg">{t("notAvailable")}</p>;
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

  const { metrics } = state;
  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="metrics" className="flex flex-col gap-4">
        <h2 id="metrics" className="text-xl font-semibold">
          {t("metrics.title")}
        </h2>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(["users_total", "onboarded", "active_7d", "photos_stored"] as const).map((key) => (
            <div key={key} className="rounded-xl border p-4">
              <dt className="text-base">{t(`metrics.${key}`)}</dt>
              <dd className="text-3xl font-semibold">{metrics[key]}</dd>
            </div>
          ))}
        </dl>
        <h3 className="text-lg font-semibold">{t("metrics.signups")}</h3>
        {metrics.signups_by_day.length === 0 ? (
          <p className="text-base">{t("metrics.noSignups")}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-base">
            {metrics.signups_by_day.map(({ day, count }) => (
              <li key={day}>
                {t("metrics.signupDay", {
                  // Noon, so the calendar day doesn't shift in any time zone.
                  day: format.dateTime(new Date(`${day}T12:00:00`), { day: "numeric", month: "short" }),
                  count,
                })}
              </li>
            ))}
          </ul>
        )}
        <h3 id="metrics-today" className="text-lg font-semibold">
          {t("metrics.today")}
        </h3>
        <p className="text-base">{t("metrics.capsReset")}</p>
        <dl aria-labelledby="metrics-today" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(
            [
              ["turns_today", metrics.turns_today, metrics.turns_cap],
              ["demo_turns_today", metrics.demo_turns_today, metrics.demo_turns_cap],
              ["demo_sessions_today", metrics.demo_sessions_today, null],
            ] as const
          ).map(([key, count, cap]) => (
            <div key={key} className="rounded-xl border p-4">
              <dt className="text-base">{t(`metrics.${key}`)}</dt>
              <dd className="text-3xl font-semibold">{cap == null ? count : t("metrics.ofCap", { count, cap })}</dd>
            </div>
          ))}
        </dl>
        <a href={PLAN_USAGE_URL} rel="noopener" target="_blank" className="min-h-11 self-start py-2 text-lg underline">
          {t("metrics.planUsage")}
          <span className="sr-only"> {t("newTab")}</span>
        </a>
      </section>
      <Accounts />
    </div>
  );
}

type Found = { email: string; banned: boolean; created_at: string | null };

async function call(body: Record<string, string>): Promise<{ status: number; data: Record<string, unknown> }> {
  const response = await fetch("/api/admin/users", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json().catch(() => ({})) };
}

// Find an account by email, then block, unblock or delete it. Deleting asks for the email again.
function Accounts() {
  const t = useTranslations("Admin");
  const [email, setEmail] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);

  async function act(action: "find" | "block" | "unblock" | "delete") {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const target = action === "find" ? email.trim() : found!.email;
      const { status, data } = await call({ email: target, action, ...(action === "delete" ? { confirm_email: confirmEmail.trim() } : {}) });
      if (status === 200 && action === "delete") {
        setFound(null);
        setConfirming(false);
        setConfirmEmail("");
        setNotice(t("accounts.deleted"));
        searchInput.current?.focus();
      } else if (status === 200) {
        setFound(data as Found);
        if (action !== "find") setNotice(t(action === "block" ? "accounts.blocked" : "accounts.unblocked"));
      } else {
        if (action === "find") setFound(null);
        const refused = data.error === "self" || data.error === "admin" ? data.error : "invalid";
        const key =
          status === 404 ? "notFound" : status === 400 ? refused : status === 401 || status === 403 ? "session" : "unavailable";
        setNotice(t(`accounts.errors.${key}`));
      }
    } catch {
      setNotice(t("accounts.errors.unavailable"));
    } finally {
      setBusy(false);
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setConfirming(false);
    void act("find");
  }

  return (
    <section aria-labelledby="accounts" className="flex flex-col gap-4 border-t pt-6">
      <h2 id="accounts" className="text-xl font-semibold">
        {t("accounts.title")}
      </h2>
      <form onSubmit={search} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-lg">
          {t("accounts.email")}
          <input
            ref={searchInput}
            type="email"
            value={email}
            onChange={(event) => {
              // A new address clears the last result, so no action lands on the wrong account.
              setEmail(event.target.value);
              setFound(null);
              setConfirming(false);
              setConfirmEmail("");
            }}
            autoComplete="off"
            required
            maxLength={254}
            className="rounded-xl border px-4 py-3"
          />
        </label>
        <button type="submit" aria-busy={busy} className="self-start rounded-xl border px-6 py-3 text-lg aria-busy:opacity-80">
          {t("accounts.find")}
        </button>
      </form>
      <p role="status" className="min-h-6 text-base">
        {notice}
      </p>
      {found && (
        <div className="flex flex-col gap-3 rounded-xl border p-4">
          <p className="text-lg">{found.email}</p>
          <p className="text-base">{t(found.banned ? "accounts.statusBlocked" : "accounts.statusActive")}</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              aria-busy={busy}
              onClick={() => void act(found.banned ? "unblock" : "block")}
              className="rounded-xl border px-5 py-3 text-lg"
            >
              {t(found.banned ? "accounts.unblock" : "accounts.block")}
            </button>
            {!confirming && (
              <button ref={deleteButton} type="button" onClick={() => setConfirming(true)} className="min-h-11 py-2 text-lg underline">
                {t("accounts.delete")}
              </button>
            )}
          </div>
          {confirming && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void act("delete");
              }}
              className="flex flex-col gap-3"
            >
              <p className="text-base">{t("accounts.deleteWarning")}</p>
              <label className="flex flex-col gap-1 text-lg">
                {t("accounts.confirmLabel")}
                <input
                  type="email"
                  value={confirmEmail}
                  onChange={(event) => setConfirmEmail(event.target.value)}
                  autoComplete="off"
                  required
                  maxLength={254}
                  autoFocus
                  className="rounded-xl border px-4 py-3"
                />
              </label>
              <div className="flex flex-wrap gap-3">
                <button type="submit" aria-busy={busy} className="rounded-xl border px-5 py-3 text-lg font-semibold">
                  {t("accounts.confirmDelete")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirming(false);
                    setConfirmEmail("");
                    requestAnimationFrame(() => deleteButton.current?.focus());
                  }}
                  className="min-h-11 py-2 text-lg underline"
                >
                  {t("accounts.cancel")}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
