/**
 * When a shoot can be booked, always in India time. Same-day bookings aren't offered. A next-day
 * booking is possible at twice the usual price, with at least 16 hours between the request and
 * the start. A date under a week away gets a quick reply, and its quote needs confirming by the
 * day before the event. apps-script/Code.gs applies the same rules on its side.
 */

export const OWNER_PHONE = "+91 98844 26838";
export const OWNER_TEL = "+919884426838";
/** Next-day bookings cost this many times the usual price. */
export const NEXT_DAY_MULTIPLIER = 2;
/** The advance, in percent: the usual one, and a next-day booking's. */
export const ADVANCE_PCT = 30;
export const NEXT_DAY_ADVANCE_PCT = 50;
/** The least time between a request and the start of the event. */
export const MIN_NOTICE_HOURS = 16;
/** Dates fewer than this many days away are short notice. */
export const SHORT_NOTICE_DAYS = 7;
/** Hours the base price covers; each hour beyond is charged. */
export const BASE_HOURS = 3;

const IST_MINUTES = 330; // India has no daylight saving.
const DAY_MS = 86_400_000;

const utc = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

/** A calendar day in India as YYYY-MM-DD. */
export function istDate(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_MINUTES * 60_000).toISOString().slice(0, 10);
}

/** YYYY-MM-DD moved by `n` days. */
export function addDays(iso: string, n: number): string {
  return new Date(utc(iso) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b` (both YYYY-MM-DD). */
export function daysBetween(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / DAY_MS);
}

/** Hours from `now` until the event starts, from its date and "HH:MM" in India time. */
export function hoursUntil(date: string, time: string, now: Date = new Date()): number {
  const [hh, mm] = time.split(":").map(Number);
  const start = utc(date) + (hh * 60 + mm - IST_MINUTES) * 60_000;
  return (start - now.getTime()) / 3_600_000;
}

export type BookingWindow =
  | { kind: "none" }
  | { kind: "past" }
  | { kind: "today" }
  | { kind: "next-day" }
  /** Tomorrow, but first asked for on an earlier day (`askedDay`): the usual price. */
  | { kind: "tomorrow"; askedDay: string }
  /** Tomorrow, but when they first asked isn't known here, so neither is the price. */
  | { kind: "maybe-next-day" }
  | { kind: "short"; days: number; confirmBy: string }
  | { kind: "normal"; days: number };

/**
 * How far away a date is, as a booking: "today" can't be booked, "next-day" costs double.
 * `asked` is when the client first asked for this date (see `askedAt`); a date that is tomorrow
 * but was asked for on an earlier day is "tomorrow", at the usual price, as the script reads it.
 * Left out, they are asking now (the contact form). `null`: not known, so tomorrow is
 * "maybe-next-day".
 */
export function bookingWindow(
  date: string,
  now: Date = new Date(),
  asked?: Date | null,
): BookingWindow {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { kind: "none" };
  const today = istDate(now);
  const days = daysBetween(today, date);
  if (days < 0) return { kind: "past" };
  if (days === 0) return { kind: "today" };
  if (days === 1) {
    if (asked === null) return { kind: "maybe-next-day" };
    const askedDay = asked && asked.getTime() < now.getTime() ? istDate(asked) : today;
    return askedDay < today ? { kind: "tomorrow", askedDay } : { kind: "next-day" };
  }
  if (days < SHORT_NOTICE_DAYS) return { kind: "short", days, confirmBy: addDays(date, -1) };
  return { kind: "normal", days };
}

/** When the client first asked for a date (YYYY-MM-DD), as an ISO timestamp, from the script. */
export type Ask = { date: string; at: string };

/** Only well-formed asks survive, so an old or tampered answer can't break the page. */
export function cleanAsks(raw: unknown): Ask[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .filter(
      (a): a is Ask =>
        !!a &&
        typeof a === "object" &&
        typeof (a as Ask).date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test((a as Ask).date) &&
        typeof (a as Ask).at === "string" &&
        !Number.isNaN(new Date((a as Ask).at).getTime()),
    )
    .slice(0, 12)
    .map((a) => ({ date: a.date, at: a.at }));
}

/**
 * What the page knows of when the client first asked for each date: `list` from the script.
 * `live`: it came from this visit's link check, so a date it doesn't hold hasn't been asked
 * for yet. Otherwise it's what this device kept from an earlier visit, which knows only the
 * dates it holds.
 */
export type Asks = { list: Ask[]; live: boolean };

/**
 * When the client first asked for `date`: the earliest time `asks` holds for it, or `now` when
 * a live list holds none (this brief is the first ask). The 16 hours and the next-day price
 * count from this moment, as they do in the script. `null` when it isn't known (no check has
 * answered, or a kept list without this date), so the page doesn't guess.
 */
export function askedAt(date: string, asks: Asks | null, now: Date = new Date()): Date | null {
  if (!asks) return null;
  let first = Infinity;
  for (const a of asks.list) {
    if (a.date !== date) continue;
    const t = new Date(a.at).getTime();
    if (t < first) first = t;
  }
  if (first === Infinity) return asks.live ? now : null;
  return new Date(Math.min(first, now.getTime()));
}

/** `asks` with `date` first asked at `at`, unless it already holds an earlier time for it. */
export function withAsk(asks: Asks, date: string, at: Date): Asks {
  if (askedAt(date, { list: asks.list, live: false }, at) !== null) return asks;
  return { ...asks, list: [...asks.list, { date, at: at.toISOString() }].slice(-12) };
}

/** True when `from` is more than a minute before `now`: the time counts from an earlier ask. */
export function askedEarlier(from: Date, now: Date = new Date()): boolean {
  return from.getTime() < now.getTime() - 60_000;
}

/** "Mon, 14 Dec" (or its Tamil form) for a YYYY-MM-DD. */
export function niceDay(iso: string, locale: string = "en"): string {
  return new Intl.DateTimeFormat(locale === "ta" ? "ta-IN" : "en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(utc(iso)));
}

/** "Up to 3 hours (included)", "5 hours (+2 extra)", "8 hours, a full day (+5 extra)". */
export function hoursLabel(h: string): string {
  const n = Number(h);
  if (!Number.isFinite(n) || n <= 0) return h;
  if (n <= BASE_HOURS) return `Up to ${BASE_HOURS} hours (included)`;
  return `${n} hours${n >= 8 ? ", a full day" : ""} (+${n - BASE_HOURS} extra)`;
}
