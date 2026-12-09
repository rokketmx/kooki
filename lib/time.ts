// Dates and clock times in the person's time zone (profile_rules.tz). Memory stores local dates
// (YYYY-MM-DD) and local clock times (HH:MM); instants are ISO 8601. Day arithmetic runs on UTC
// midnights, so it never drifts with daylight saving.

export type LocalNow = { date: string; minutes: number; weekday: number };

const pad = (n: number) => String(n).padStart(2, "0");

export function localNow(now: Date, timeZone: string): LocalNow {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  const date = `${get("year")}-${get("month")}-${get("day")}`;
  return { date, minutes: Number(get("hour")) * 60 + Number(get("minute")), weekday: weekdayOf(date) };
}

function utcDay(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

// 1 = Monday … 7 = Sunday.
export function weekdayOf(date: string): number {
  return new Date(utcDay(date) * 86_400_000).getUTCDay() || 7;
}

export function addDays(date: string, days: number): string {
  const at = new Date((utcDay(date) + days) * 86_400_000);
  return `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;
}

export function daysBetween(from: string, to: string): number {
  return utcDay(to) - utcDay(from);
}

// The next date on that weekday, today included.
export function nextWeekday(today: string, weekday: number): string {
  return addDays(today, (weekday - weekdayOf(today) + 7) % 7);
}

export function clockToMinutes(clock: string): number {
  const [h, m] = clock.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToClock(minutes: number): string {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  return `${pad(Math.floor(wrapped / 60))}:${pad(wrapped % 60)}`;
}
