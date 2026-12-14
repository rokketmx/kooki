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

const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const NEXT_WEEK = "_next_week";
// How far back a month and day still mean the one that just went by (a fee that was due last week).
const JUST_PASSED_DAYS = 30;

// The coming one, or the one that just passed. Null for a day that doesn't exist ("february_30").
function monthDay(today: string, month: number, day: number): string | null {
  const year = Number(today.slice(0, 4));
  // Four years ahead, so February 29 always finds its leap year.
  const dates = [-1, 0, 1, 2, 3, 4].map((offset) => year + offset).map((y) => `${y}-${pad(month)}-${pad(day)}`).filter((date) => addDays(date, 0) === date);
  return dates.find((date) => daysBetween(today, date) >= -JUST_PASSED_DAYS) ?? null;
}

// The next date with that number, today included ("el 30" said on the 31st is next month's).
function dayOfMonth(today: string, day: number): string | null {
  if (day < 1 || day > 31) return null;
  for (let date = today; ; date = addDays(date, 1)) if (Number(date.slice(8)) === day) return date;
}

// A day as the model copies it from what the person said: "today", "tomorrow", "friday" (the next one,
// today included), "friday_next_week", "in_3_days" or "december_23"; "day_30" is what the code writes for "el 30" (lib/ai/apply-turn.ts). Null when it's none of them.
// The model names the day and the code does the arithmetic, because the model gets it wrong. It still
// writes some calendar dates as "2026-01-12": the month and day are the person's, the year is its guess.
export function resolveDay(today: string, said: string): string | null {
  const word = said.trim().toLowerCase().replace(/\s+/g, "_");
  if (word === "today") return today;
  if (word === "tomorrow") return addDays(today, 1);
  const inDays = /^in_(\d{1,2})_days?$/.exec(word);
  if (inDays) return addDays(today, Number(inDays[1]));
  const number = /^day_(\d{1,2})$/.exec(word);
  if (number) return dayOfMonth(today, Number(number[1]));
  const named = /^([a-z]+)_(\d{1,2})$/.exec(word);
  if (named) return monthDay(today, MONTHS.indexOf(named[1]) + 1, Number(named[2]));
  const numbers = /^\d{4}-(\d{2})-(\d{2})$/.exec(word);
  if (numbers) return monthDay(today, Number(numbers[1]), Number(numbers[2]));
  const nextWeek = word.endsWith(NEXT_WEEK);
  const weekday = WEEKDAYS.indexOf(nextWeek ? word.slice(0, -NEXT_WEEK.length) : word) + 1;
  if (weekday === 0) return null;
  return nextWeek ? addDays(today, 7 - weekdayOf(today) + weekday) : nextWeekday(today, weekday);
}

export function clockToMinutes(clock: string): number {
  const [h, m] = clock.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToClock(minutes: number): string {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  return `${pad(Math.floor(wrapped / 60))}:${pad(wrapped % 60)}`;
}
