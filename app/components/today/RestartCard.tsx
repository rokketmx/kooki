"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { isAway } from "@/lib/restart";
import { Companion } from "../Companion";
import type { MemorySource } from "../memory/source";

// Reinicio sin culpa (USER-FLOWS D6), for an account: opening kooki after days away asks, under the
// capture box, "Shall we start today with just one thing?". POST /api/restart has already filed the old follow-ups in Archived by
// then. Shown once per absence (this browser remembers it), with no red and no count of days.
type Props = {
  source: Pick<MemorySource, "load">;
  // "Yes, one thing" (or "Not now"): focus goes to the capture box.
  onDone: () => void;
  // Something was filed: the screens that show memory read it again.
  onArchived: () => void;
  // Whether the card is on screen, so the main screen shows one card under the box at a time.
  onShown?: (shown: boolean) => void;
};

const SEEN_KEY = "kooki_restart_seen";

function seen(latest: string): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === latest;
  } catch {
    return false;
  }
}

function markSeen(latest: string): void {
  try {
    localStorage.setItem(SEEN_KEY, latest);
  } catch {
    // Without storage the question may come back on the next visit; nothing else changes.
  }
}

async function restart(): Promise<number | null> {
  const response = await fetch("/api/restart", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  if (!response.ok) return null;
  const body = (await response.json()) as { away?: unknown; archived?: unknown };
  return body.away === true && typeof body.archived === "number" ? body.archived : null;
}

// One call per absence, however many times the screen mounts (React mounts twice in development, and a
// second call would find nothing left to file and say so).
let running: { latest: string; filed: Promise<number | null> } | null = null;
function restartOnce(latest: string): Promise<number | null> {
  if (running?.latest !== latest) running = { latest, filed: restart() };
  return running.filed;
}

export function RestartCard({ source, onDone, onArchived, onShown }: Props) {
  const t = useTranslations("Restart");
  const headingId = useId();
  const [archived, setArchived] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      // learned is rewritten when kooki opens: it says nothing about being away.
      const stamps = (await source.load()).filter((row) => row.doc !== "learned").map((row) => row.updated_at);
      if (!isAway(stamps, new Date())) return;
      const latest = [...stamps].sort().at(-1)!;
      if (seen(latest)) return;
      const filed = await restartOnce(latest);
      if (filed === null) return;
      markSeen(latest);
      if (live) setArchived(filed);
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [source]);

  useEffect(() => {
    if (archived) onArchived();
  }, [archived, onArchived]);

  useEffect(() => {
    onShown?.(archived !== null);
  }, [archived, onShown]);

  if (archived === null) return null;
  const close = () => {
    setArchived(null);
    onDone();
  };
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-2xl border p-5">
      <h2 id={headingId} className="flex items-center gap-2 text-lg font-semibold">
        <Companion mood="calm" />
        <span>{t("question")}</span>
      </h2>
      {archived > 0 && (
        <p className="text-base">
          {t.rich("archived", {
            count: archived,
            link: (chunks: ReactNode) => (
              <Link href="/app/memory" className="underline">
                {chunks}
              </Link>
            ),
          })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={close} className="rounded-xl bg-accent px-5 py-3 text-lg text-on-accent">
          {t("start")}
        </button>
        <button type="button" onClick={close} className="min-h-11 py-2 text-lg underline">
          {t("later")}
        </button>
      </div>
    </section>
  );
}
