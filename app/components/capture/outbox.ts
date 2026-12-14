"use client";

// Captures that couldn't be sent (no connection, or the session had ended) wait on this phone and go out
// when they can (USER-FLOWS §12). Text only: a photo stays in the box. They belong to one account:
// logging out, deleting it or someone else using kooki on the same phone takes them away.

export type Waiting = { id: string; text: string; from?: "voice" | "shared"; captured_at: string };

// Whose phone this is while there's no connection to ask: set once the person is in with their consent,
// forgotten when anyone logs in.
const ACCOUNT_KEY = "kooki.account";
const OUTBOX = "kooki.outbox.";
const outboxKey = (userId: string) => `${OUTBOX}${userId}`;
const MAX_WAITING = 50;

// Some private modes refuse storage: then nothing waits here and the text stays in the box.
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export const knownAccount = (): string | null => read(ACCOUNT_KEY);
export const forgetAccount = (): void => void write(ACCOUNT_KEY, null);

function removeOutboxes(except?: string): void {
  try {
    const keys = Object.keys(localStorage).filter((key) => key.startsWith(OUTBOX) && key !== except);
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    // Without storage there was nothing waiting.
  }
}

// The person is in: this is their phone now, so what someone else left waiting here goes.
export function rememberAccount(userId: string): void {
  removeOutboxes(outboxKey(userId));
  write(ACCOUNT_KEY, userId);
}

function isWaiting(value: unknown): value is Waiting {
  const item = value as Waiting | null;
  return typeof item === "object" && item !== null && [item.id, item.text, item.captured_at].every((field) => typeof field === "string");
}

export function waitingFor(userId: string): Waiting[] {
  try {
    const items: unknown = JSON.parse(read(outboxKey(userId)) ?? "[]");
    return Array.isArray(items) ? items.filter(isWaiting) : [];
  } catch {
    return [];
  }
}

function store(userId: string, items: readonly Waiting[]): boolean {
  return write(outboxKey(userId), items.length > 0 ? JSON.stringify(items) : null);
}

// False when it can't be kept here: the text has to stay in the box.
export function keepForLater(userId: string, capture: Pick<Waiting, "text" | "from">, now = new Date()): boolean {
  const items = waitingFor(userId);
  if (items.length >= MAX_WAITING) return false;
  return store(userId, [...items, { ...capture, id: crypto.randomUUID(), captured_at: now.toISOString() }]);
}

// Logging out or deleting the account: nothing waiting stays on this phone.
export function clearOutbox(): void {
  removeOutboxes();
  forgetAccount();
}

// "kept": it's in the account's memory now. Anything else stops the round and leaves it waiting.
export type SendWaiting = (userId: string, item: Waiting) => Promise<"kept" | "partly" | "stopped">;
export type Sent = { sent: number; partly: boolean };

// Oldest first, one at a time, each taken off the list as soon as the server has it. One round at a time
// across tabs, so two open tabs don't send the same capture twice.
export async function sendWaiting(userId: string, send: SendWaiting): Promise<Sent> {
  const round = async (): Promise<Sent> => {
    let sent = 0;
    let partly = false;
    for (let [next] = waitingFor(userId); next; [next] = waitingFor(userId)) {
      const { id } = next;
      const result = await send(userId, next);
      if (result === "stopped") break;
      if (!store(userId, waitingFor(userId).filter((item) => item.id !== id))) break;
      sent++;
      partly ||= result === "partly";
    }
    return { sent, partly };
  };
  if (!navigator.locks) return round();
  return navigator.locks.request(outboxKey(userId), { ifAvailable: true }, (lock) => (lock ? round() : { sent: 0, partly: false }));
}
