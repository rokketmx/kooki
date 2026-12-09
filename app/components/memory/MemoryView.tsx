"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { EDITABLE, listItems, type Item, type ItemDoc } from "@/lib/memory/docs";
import { displayName } from "@/lib/memory/profile";
import type { DocRow, MemorySource, Outcome } from "./source";

type State = { status: "loading" } | { status: "unavailable" } | { status: "ready"; docs: DocRow[] };

const PRIMARY = "rounded-xl bg-foreground px-6 py-3 text-lg text-background aria-busy:opacity-80";
const SECONDARY = "rounded-xl border px-5 py-3 text-lg aria-busy:opacity-80";
const QUIET = "min-h-11 py-2 text-lg underline";

// The text kooki shows first for an item: the field a person would recognize it by.
const PRIMARY_FIELD: Record<ItemDoc, string> = {
  groceries: "name",
  household: "name",
  family: "nickname",
  followups: "topic",
  nutrition_log: "label",
  calendar_context: "title",
  parking_lot: "text",
  learned: "key",
};

// USER-FLOWS F: see what kooki remembers, correct a fact, delete one, export everything.
// Readable cards first; the raw JSON of each document is one tap away. Notices appear next to the
// row that was touched, so they're seen on a small phone too.
export function MemoryView({ source }: { source: MemorySource }) {
  const t = useTranslations("Memory");
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(
    () =>
      source
        .load()
        .then((docs) => setState({ status: "ready", docs }))
        .catch(() => setState({ status: "unavailable" })),
    [source],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // After a write the screen reads again (also after a clash, to show what is stored now). A wrong
  // value changes nothing, so the person's draft stays as it is.
  async function settle(result: Outcome): Promise<Outcome> {
    if (result === "signed_out") router.replace("/login");
    else if (result !== "invalid" && result !== "unavailable") await load();
    return result;
  }

  if (state.status === "loading") return <p role="status">{t("loading")}</p>;
  if (state.status === "unavailable") {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="text-lg">
          {t("errors.unavailable")}
        </p>
        <button type="button" onClick={() => void load()} className="self-start rounded-xl border px-6 py-3 text-lg">
          {t("retry")}
        </button>
      </div>
    );
  }

  const profile = state.docs.find((row) => row.doc === "profile_rules");
  const others = state.docs.filter((row) => row.doc !== "profile_rules" && listItems(row.doc as ItemDoc, row.content).length > 0);

  return (
    <div className="flex flex-col gap-6">
      <p className="text-lg">{t("intro")}</p>
      <ExportButton source={source} />
      {profile && <ProfileCard row={profile} />}
      {others.length === 0 && <p className="text-lg">{t("empty")}</p>}
      {others.map((row) => (
        <section key={row.doc} aria-labelledby={`doc-${row.doc}`} className="flex flex-col gap-3 rounded-xl border p-4">
          <h2 id={`doc-${row.doc}`} className="text-xl font-semibold">
            {t(`docs.${row.doc}`)}
          </h2>
          <ul className="flex flex-col gap-4">
            {listItems(row.doc as ItemDoc, row.content).map((item) => (
              <ItemRow
                key={item.id}
                doc={row.doc as ItemDoc}
                item={item}
                onEdit={async (changes) => settle(await source.editItem(row.doc, item.id, changes))}
                onDelete={async () => settle(await source.deleteItem(row.doc, item.id))}
              />
            ))}
          </ul>
          <RawJson row={row} />
        </section>
      ))}
    </div>
  );
}

// A fetch rather than a plain link, so an ended session or a backend that doesn't answer shows a
// notice instead of saving an error as the file.
function ExportButton({ source }: { source: MemorySource }) {
  const t = useTranslations("Memory");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function download() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(source.exportHref);
      if (response.status === 401) return router.replace("/login");
      if (!response.ok) return setNotice(t("errors.unavailable"));
      const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "kooki-memory.json";
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
      setNotice(t("exported"));
    } catch {
      setNotice(t("errors.unavailable"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => void download()} aria-busy={busy} className={`${SECONDARY} self-start`}>
        {t("export")}
      </button>
      <p role="status" aria-live="polite" className="min-h-6 text-base">
        {notice}
      </p>
    </div>
  );
}

function ProfileCard({ row }: { row: DocRow }) {
  const t = useTranslations("Memory");
  const tOnboarding = useTranslations("Onboarding");
  const name = displayName(row.content);
  const focus = Array.isArray(row.content.focus) ? (row.content.focus as string[]) : [];
  return (
    <section aria-labelledby="doc-profile_rules" className="flex flex-col gap-3 rounded-xl border p-4">
      <h2 id="doc-profile_rules" className="text-xl font-semibold">
        {t("docs.profile_rules")}
      </h2>
      <p className="text-lg">{name ? t("profile.name", { name }) : t("profile.noName")}</p>
      {focus.length > 0 && (
        <p className="text-lg">
          {t("profile.focus", {
            list: focus.map((option) => tOnboarding(`focus.options.${option}` as "focus.options.work")).join(", "),
          })}
        </p>
      )}
      <Link href="/app/settings" className={`${QUIET} self-start`}>
        {t("profile.change")}
      </Link>
      <RawJson row={row} />
    </section>
  );
}

function RawJson({ row }: { row: DocRow }) {
  const t = useTranslations("Memory");
  return (
    <details>
      <summary className={`${QUIET} cursor-pointer`}>{t("json")}</summary>
      {/* Focusable, so a keyboard can scroll it sideways. */}
      <pre tabIndex={0} aria-label={t("jsonOf", { doc: t(`docs.${row.doc}`) })} className="mt-2 overflow-x-auto rounded-lg border p-3 text-sm">
        {JSON.stringify(row.content, null, 2)}
      </pre>
    </details>
  );
}

type Mode = "view" | "edit" | "confirmDelete";

function ItemRow({
  doc,
  item,
  onEdit,
  onDelete,
}: {
  doc: ItemDoc;
  item: Item;
  onEdit: (changes: Record<string, string>) => Promise<Outcome>;
  onDelete: () => Promise<Outcome>;
}) {
  const t = useTranslations("Memory");
  const [mode, setMode] = useState<Mode>("view");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Only the editable fields this item actually has (a recurring event has no date).
  const fields = EDITABLE[doc].filter((field) => typeof item[field] === "string");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const editButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  // Which button gets focus when the row returns to its plain view (the buttons mount again then).
  const returnFocus = useRef<"edit" | "delete" | null>(null);

  useEffect(() => {
    if (mode !== "view" || !returnFocus.current) return;
    (returnFocus.current === "edit" ? editButton : deleteButton).current?.focus();
    returnFocus.current = null;
  }, [mode]);

  const primary = PRIMARY_FIELD[doc];
  const key = `learned.${String(item.key)}`;
  const title =
    doc === "learned" ? (t.has(key) ? t(key as "learned.push_hour") : String(item.key)) : String(item[primary] ?? "");
  const details = fields
    .filter((field) => field !== primary)
    .map((field) => `${t(`fields.${field}` as "fields.name")}: ${String(item[field])}`);

  function back(focus: "edit" | "delete") {
    returnFocus.current = focus;
    setMode("view");
  }

  async function run(action: () => Promise<Outcome>, focus: "edit" | "delete") {
    setBusy(true);
    setNotice(null);
    try {
      const result = await action();
      if (result === "ok" || result === "gone" || result === "signed_out") return back(focus);
      // A clash reloads the row: show what is stored now and let them try again.
      if (result === "conflict") back(focus);
      setNotice(t(`errors.${result}`));
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const changes = Object.fromEntries(Object.entries(draft).filter(([field, value]) => value !== item[field]));
    if (Object.keys(changes).length === 0) return back("edit");
    void run(() => onEdit(changes), "edit");
  }

  const status = (
    <p role="status" aria-live="polite" className="min-h-6 text-base">
      {notice}
    </p>
  );

  if (mode === "edit") {
    return (
      <li>
        <form onSubmit={save} className="flex flex-col gap-3">
          {fields.map((field, index) => (
            <label key={field} className="flex flex-col gap-1 text-lg">
              <span>
                {t(`fields.${field}` as "fields.name")}
                {t.has(`formats.${field}`) && <span className="text-base"> ({t(`formats.${field}` as "formats.time")})</span>}
              </span>
              <input
                value={draft[field] ?? ""}
                onChange={(event) => setDraft((current) => ({ ...current, [field]: event.target.value }))}
                maxLength={280}
                autoFocus={index === 0}
                className="rounded-xl border px-4 py-3"
              />
            </label>
          ))}
          {status}
          <div className="flex flex-wrap gap-3">
            <button type="submit" aria-busy={busy} className={PRIMARY}>
              {t("save")}
            </button>
            <button type="button" onClick={() => back("edit")} className={QUIET}>
              {t("cancel")}
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="flex flex-col gap-2">
      <p className="text-lg">{title}</p>
      {details.length > 0 && <p className="text-base">{details.join(" · ")}</p>}
      {mode === "confirmDelete" ? (
        <>
          <p className="text-lg">{t("confirmQuestion", { item: title })}</p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              aria-busy={busy}
              autoFocus
              onClick={() => void run(onDelete, "delete")}
              className={SECONDARY}
              aria-label={t("confirmDeleteItem", { item: title })}
            >
              {t("confirmDelete")}
            </button>
            <button type="button" onClick={() => back("delete")} className={QUIET}>
              {t("cancel")}
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {fields.length > 0 && (
            <button
              ref={editButton}
              type="button"
              onClick={() => {
                setNotice(null);
                setDraft(Object.fromEntries(fields.map((field) => [field, String(item[field])])));
                setMode("edit");
              }}
              className={SECONDARY}
              aria-label={t("editItem", { item: title })}
            >
              {t("edit")}
            </button>
          )}
          <button
            ref={deleteButton}
            type="button"
            onClick={() => {
              setNotice(null);
              setMode("confirmDelete");
            }}
            className={QUIET}
            aria-label={t("deleteItem", { item: title })}
          >
            {t("delete")}
          </button>
        </div>
      )}
      {status}
    </li>
  );
}
