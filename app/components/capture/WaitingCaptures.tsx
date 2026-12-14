"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { sendWaitingCapture } from "./account-turn";
import { sendWaiting, waitingFor, type Sent } from "./outbox";

// What is waiting on this phone for a connection (USER-FLOWS §12): how many, and that they go out by
// themselves when it's back (on opening kooki, on the browser's "online", after the next capture).
type Props = {
  userId: string;
  // The account's memory was reached: without that there's no point in trying.
  canSend: boolean;
  // Changes after each capture: another try, and another count.
  attempt: number;
  onSent: () => void;
};

export function WaitingCaptures({ userId, canSend, attempt, onSent }: Props) {
  const t = useTranslations("Waiting");
  const [count, setCount] = useState(() => waitingFor(userId).length);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Sent | null>(null);

  const send = useCallback(async () => {
    const before = waitingFor(userId).length;
    // Nothing left to send: last round's good news has been read by now.
    if (before === 0) setDone(null);
    if (before > 0 && canSend) {
      setBusy(true);
      const sent = await sendWaiting(userId, sendWaitingCapture);
      setBusy(false);
      if (sent.sent > 0) {
        setDone(sent);
        onSent();
      }
    }
    setCount(waitingFor(userId).length);
  }, [userId, canSend, onSent]);

  useEffect(() => {
    const id = setTimeout(() => void send(), 0);
    return () => clearTimeout(id);
  }, [send, attempt]);

  useEffect(() => {
    const online = () => void send();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [send]);

  return (
    <div className="flex flex-col gap-2 empty:hidden">
      <p role="status" aria-live="polite" className="text-lg empty:hidden">
        {count > 0 ? t("count", { count }) : done && t(done.partly ? "donePartly" : "done", { count: done.sent })}
      </p>
      {count > 0 && canSend && (
        <button type="button" onClick={() => void send()} aria-busy={busy} className="self-start rounded-xl border px-5 py-3 text-lg aria-busy:opacity-80">
          {t(busy ? "sending" : "sendNow")}
        </button>
      )}
    </div>
  );
}
