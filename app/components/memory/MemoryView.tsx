"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { EDITABLE, EDIT_MAX, listItems, type Item, type ItemDoc } from "@/lib/memory/docs";
import { displayName } from "@/lib/memory/profile";
import { LearnedSection } from "../learned/LearnedSection";
import type { ArchiveRow, DocRow, MemorySource, Outcome } from "./source";

type State =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "ready"; docs: DocRow[]; archived: ArchiveRow[]; photos: ReadonlySet<string> };
const NO_PHOTOS: ReadonlySet<string> = new Set();

const PRIMARY = "rounded-xl bg-accent px-6 py-3 text-lg text-on-accent aria-busy:opacity-80";
const SECONDARY = "rounded-xl border px-5 py-3 text-lg aria-busy:opacity-80";
const QUIET = "min-h-11 py-2 text-lg underline";
// From this many characters a field wraps onto several lines while it's edited.
const LONG_FIELD = 80;
// A long field counts down from here, so the limit never comes as a surprise.
const NEAR_LIMIT = 40;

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

// A meal or a flyer saved from a photo links to it through the server, which checks it's theirs
// (ARCHITECTURE §7). Only while the photo is still kept: past the retention the link goes away.
const PHOTO_KEY = /^photos\/([0-9a-f-]{36})\.jpg$/;
function photoHref(item: Item, photos: ReadonlySet<string>): string | null {
  const id = typeof item.photo_key === "string" ? PHOTO_KEY.exec(item.photo_key)?.[1] : undefined;
  return id && photos.has(id) ? `/api/photos/${id}` : null;
}

function titleOf(doc: ItemDoc, item: Item): string {
  return String(item[PRIMARY_FIELD[doc]] ?? "");
}

// USER-FLOWS F: see what kooki remembers, correct a fact, delete one, export everything, and get back
// what the assistant archived.
// Readable cards first; the raw JSON of each document is one tap away. Notices appear next to the
// row that was touched, so they're seen on a small phone too.
export function MemoryView({ source }: { source: MemorySource }) {
  const t = useTranslations("Memory");
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(
    () =>
      // Without the list of photos the screen still works: it just shows no "Ver foto".
      Promise.all([source.load(), source.archive?.load() ?? [], source.photos?.().catch(() => NO_PHOTOS) ?? NO_PHOTOS])
        .then(([docs, archived, photos]) => setState({ status: "ready", docs, archived, photos }))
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

  const archive = source.archive;
  const profile = state.docs.find((row) => row.doc === "profile_rules");
  const calories = profile?.content.nutrition_mode === "calories";
  const learned = state.docs.find((row) => row.doc === "learned" && listItems("learned", row.content).length > 0);
  const others = state.docs.filter(
    (row) => row.doc !== "profile_rules" && row.doc !== "learned" && listItems(row.doc as ItemDoc, row.content).length > 0,
  );

  return (
    <div className="flex flex-col gap-6">
      <p className="text-lg">{t("intro")}</p>
      <ExportButton source={source} />
      {profile && <ProfileCard row={profile} settingsHref={source.settingsHref} />}
      {others.length === 0 && !learned && <p className="text-lg">{t("empty")}</p>}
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
                photos={state.photos}
                calories={calories}
                onEdit={async (changes) => settle(await source.editItem(row.doc, item.id, changes))}
                onDelete={async () => settle(await source.deleteItem(row.doc, item.id))}
                onConfirm={
                  row.doc === "calendar_context" && item.status === "proposed"
                    ? async () => settle(await source.confirmWeekly(item.id))
                    : undefined
                }
              />
            ))}
          </ul>
          <RawJson row={row} />
        </section>
      ))}
      <LearnedSection row={learned} onAnswer={async (id, action) => settle(await source.answerLearned(id, action))} />
      {archive && (
        <ArchiveSection
          rows={state.archived}
          onRestore={async (id) => settle(await archive.restore(id))}
          onRemove={async (id) => settle(await archive.remove(id))}
        />
      )}
    </div>
  );
}

// Folded by default: what the assistant took off a list, waiting to come back or go for good. The
// notice lives at the section and focus returns to its summary, since a restored row leaves the list.
function ArchiveSection({
  rows,
  onRestore,
  onRemove,
}: {
  rows: ArchiveRow[];
  onRestore: (id: string) => Promise<Outcome>;
  onRemove: (id: string) => Promise<Outcome>;
}) {
  const t = useTranslations("Memory");
  const [notice, setNotice] = useState<string | null>(null);
  const summary = useRef<HTMLElement>(null);

  function done(message: string) {
    setNotice(message);
    summary.current?.focus();
  }

  return (
    <section aria-labelledby="doc-archive" className="flex flex-col gap-3 rounded-xl border p-4">
      <details onToggle={(event) => !event.currentTarget.open && setNotice(null)}>
        <summary ref={summary} className="min-h-11 cursor-pointer py-2 text-xl font-semibold">
          <h2 id="doc-archive" className="inline">
            {t("archive.title", { count: rows.length })}
          </h2>
        </summary>
        <p className="mt-3 text-lg">{t(rows.length > 0 ? "archive.intro" : "archive.empty")}</p>
        <ul className="mt-3 flex flex-col gap-4">
          {rows.map((row) => (
            <ArchivedRow key={row.id} row={row} onRestore={onRestore} onRemove={onRemove} onNotice={setNotice} onDone={done} />
          ))}
        </ul>
      </details>
      <p role="status" aria-live="polite" className="min-h-6 text-base">
        {notice}
      </p>
    </section>
  );
}

function ArchivedRow({
  row,
  onRestore,
  onRemove,
  onNotice,
  onDone,
}: {
  row: ArchiveRow;
  onRestore: (id: string) => Promise<Outcome>;
  onRemove: (id: string) => Promise<Outcome>;
  onNotice: (notice: string | null) => void;
  onDone: (notice: string) => void;
}) {
  const t = useTranslations("Memory");
  const format = useFormatter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
  // Cancel unmounts the button that had focus: give it back to "Delete for good".
  const cancelled = useRef(false);
  const title = titleOf(row.doc, row.item);

  useEffect(() => {
    if (confirming || !cancelled.current) return;
    deleteButton.current?.focus();
    cancelled.current = false;
  }, [confirming]);
  const doc = t(`docs.${row.doc}`);

  async function run(action: () => Promise<Outcome>, done: string) {
    if (busy) return;
    setBusy(true);
    onNotice(null);
    try {
      const result = await action();
      if (result === "ok" || result === "gone") return onDone(done);
      if (result === "signed_out") return;
      onNotice(result === "invalid" ? t("archive.full", { doc }) : t(`errors.${result}`));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-2">
      <p className="text-lg">{title}</p>
      <p className="text-base">
        {t("archive.from", { doc, date: format.dateTime(new Date(row.archived_at), { day: "numeric", month: "long" }) })}
      </p>
      {confirming ? (
        <>
          <p className="text-lg">{t("archive.confirmQuestion", { item: title })}</p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              aria-busy={busy}
              autoFocus
              onClick={() => void run(() => onRemove(row.id), t("archive.deleted", { item: title }))}
              className={SECONDARY}
              aria-label={t("archive.confirmDeleteItem", { item: title })}
            >
              {t("archive.confirmDelete")}
            </button>
            <button
              type="button"
              onClick={() => {
                cancelled.current = true;
                setConfirming(false);
              }}
              className={QUIET}
            >
              {t("cancel")}
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            aria-busy={busy}
            onClick={() => void run(() => onRestore(row.id), t("archive.restored", { item: title, doc }))}
            className={SECONDARY}
            aria-label={t("archive.restoreItem", { item: title })}
          >
            {t("archive.restore")}
          </button>
          <button
            ref={deleteButton}
            type="button"
            onClick={() => {
              onNotice(null);
              setConfirming(true);
            }}
            className={QUIET}
            aria-label={t("archive.deleteItem", { item: title })}
          >
            {t("archive.delete")}
          </button>
        </div>
      )}
    </li>
  );
}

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
      const file = await source.exportFile();
      if (file === "signed_out") return router.replace("/login");
      if (typeof file === "string") return setNotice(t("errors.unavailable"));
      const url = URL.createObjectURL(file.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      link.click();
      URL.revokeObjectURL(url);
      setNotice(t("exported"));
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

function ProfileCard({ row, settingsHref }: { row: DocRow; settingsHref?: MemorySource["settingsHref"] }) {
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
      {settingsHref && (
        <Link href={settingsHref} className={`${QUIET} self-start`}>
          {t("profile.change")}
        </Link>
      )}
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
  photos,
  calories,
  onEdit,
  onDelete,
  onConfirm,
}: {
  doc: ItemDoc;
  item: Item;
  photos: ReadonlySet<string>;
  // Calories show only while the person has them on.
  calories: boolean;
  onEdit: (changes: Record<string, string>) => Promise<Outcome>;
  onDelete: () => Promise<Outcome>;
  // Only for a weekly event kooki proposed and the person hasn't confirmed yet.
  onConfirm?: () => Promise<Outcome>;
}) {
  const t = useTranslations("Memory");
  const format = useFormatter();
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
  const title = titleOf(doc, item);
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
    if (busy) return;
    // A field past its limit says so under it; nothing is sent until it fits, and the field gets focus back.
    const over = event.currentTarget.querySelector<HTMLElement>("[aria-invalid=true]");
    if (over) return over.focus();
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
            <EditField
              key={field}
              label={
                <>
                  {t(`fields.${field}` as "fields.name")}
                  {t.has(`formats.${field}`) && <span className="text-base"> ({t(`formats.${field}` as "formats.time")})</span>}
                </>
              }
              value={draft[field] ?? ""}
              max={EDIT_MAX[field]!}
              onChange={(value) => setDraft((current) => ({ ...current, [field]: value }))}
              autoFocus={index === 0}
            />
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

  const photo = photoHref(item, photos);
  // A chore says when it was last done and how often it usually is (USER-FLOWS I7), from its history.
  const history = doc === "household" && Array.isArray(item.history) ? [...(item.history as string[])].sort() : [];
  const cycle =
    history.length > 0
      ? t("chore", {
          last: format.dateTime(new Date(`${history.at(-1)}T12:00:00Z`), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }),
          every: typeof item.avg_cycle_days === "number" ? item.avg_cycle_days : 0,
        })
      : null;

  return (
    <li className="flex flex-col gap-2">
      <p className="text-lg">{title}</p>
      {details.length > 0 && <p className="text-base">{details.join(" · ")}</p>}
      {cycle && <p className="text-base">{cycle}</p>}
      {calories && typeof item.kcal_est === "number" && <p className="text-base">{t("calories", { kcal: item.kcal_est })}</p>}
      {onConfirm && <p className="text-base">{t("weekly.pending")}</p>}
      {photo && (
        <a href={photo} target="_blank" rel="noopener noreferrer" className={`${QUIET} self-start`} aria-label={t("photoOf", { item: title })}>
          {t("photo")}
        </a>
      )}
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
          {onConfirm && (
            <button
              type="button"
              aria-busy={busy}
              onClick={() => void run(onConfirm, "edit")}
              className={SECONDARY}
              aria-label={t("weekly.confirmItem", { item: title })}
            >
              {t("weekly.confirm")}
            </button>
          )}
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

// One field of an item being corrected. A long one (an idea, a topic) wraps onto several lines so all of
// it shows; the memory keeps one line, so a pasted line break becomes a space and a typed one saves, as
// in a plain field. That comes from the native beforeinput: Android keyboards often send Enter without a
// key name. There is no maxLength: at the limit, Chrome on Android drops the typed space and only moves
// the cursor, while autocorrect slips past it. So every key is taken; near the limit a long field says
// how much is left, and past it a note (out loud too) says how much to remove before it saves.
function EditField({
  label,
  value,
  max,
  onChange,
  autoFocus,
}: {
  label: ReactNode;
  value: string;
  max: number;
  onChange: (value: string) => void;
  autoFocus: boolean;
}) {
  const t = useTranslations("Memory");
  const noteId = useId();
  const overId = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const long = max >= LONG_FIELD;

  useEffect(() => {
    const field = area.current;
    if (!field) return;
    const enter = (event: InputEvent) => {
      if (event.inputType !== "insertLineBreak" && event.inputType !== "insertParagraph") return;
      event.preventDefault();
      field.form?.requestSubmit();
    };
    field.addEventListener("beforeinput", enter);
    return () => field.removeEventListener("beforeinput", enter);
  }, [long]);

  const left = max - value.length;
  const near = long && left >= 0 && left <= NEAR_LIMIT;
  const describedBy = [near && noteId, left < 0 && overId].filter(Boolean).join(" ") || undefined;
  const shared = { autoFocus, enterKeyHint: "done", "aria-describedby": describedBy, "aria-invalid": left < 0, className: "rounded-xl border px-4 py-3" } as const;
  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1 text-lg">
        <span>{label}</span>
        {long ? (
          <textarea
            ref={area}
            value={value}
            onChange={(event) => onChange(event.target.value.replace(/\r?\n/g, " "))}
            rows={Math.min(8, Math.max(2, Math.ceil(value.length / 28)))}
            {...shared}
            className={`${shared.className} max-h-72 min-h-20 [field-sizing:content]`}
          />
        ) : (
          <input value={value} onChange={(event) => onChange(event.target.value)} {...shared} />
        )}
      </label>
      <p id={noteId} className="text-base empty:hidden">
        {near ? t("left", { count: left }) : null}
      </p>
      {/* Always in the page, so a screen reader announces the note when it appears. */}
      <p id={overId} role="status" aria-live="polite" className="text-base empty:sr-only">
        {left < 0 ? t("over", { count: -left }) : null}
      </p>
    </div>
  );
}
