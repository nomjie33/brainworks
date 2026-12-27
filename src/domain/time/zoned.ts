/**
 * Minimal, dependency-free time zone helpers built on Intl.
 *
 * The domain works in two kinds of time:
 * - instants (`Date`, always UTC underneath), used for stored sessions and "now";
 * - civil (wall-clock) values in the center's time zone: a `LocalDate` plus minutes after midnight.
 *
 * Conversions follow the same rules as Temporal's "compatible" disambiguation:
 * a wall time that falls in a DST gap is moved forward by the gap length, and a wall time
 * that occurs twice (DST fall-back) resolves to the earlier instant.
 */

/** A calendar date with no time zone, e.g. { year: 2026, month: 12, day: 10 }. Month is 1-12. */
export interface LocalDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

export const MINUTE_MS = 60_000;
export const DAY_MINUTES = 24 * 60;
const DAY_MS = DAY_MINUTES * MINUTE_MS;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses "YYYY-MM-DD". Returns undefined for malformed or impossible dates (e.g. 2026-02-30). */
export function parseLocalDate(value: string): LocalDate | undefined {
  const match = ISO_DATE.exec(value);
  if (!match) return undefined;
  const date = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  const roundTrip = fromEpochDay(toEpochDay(date));
  const exists =
    roundTrip.year === date.year && roundTrip.month === date.month && roundTrip.day === date.day;
  return exists ? date : undefined;
}

export function formatLocalDate(date: LocalDate): string {
  const pad = (n: number, width: number) => String(n).padStart(width, "0");
  return `${pad(date.year, 4)}-${pad(date.month, 2)}-${pad(date.day, 2)}`;
}

/** Days since 1970-01-01 (pure calendar arithmetic, no time zone involved). */
export function toEpochDay(date: LocalDate): number {
  return Math.floor(Date.UTC(date.year, date.month - 1, date.day) / DAY_MS);
}

export function fromEpochDay(epochDay: number): LocalDate {
  const d = new Date(epochDay * DAY_MS);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return fromEpochDay(toEpochDay(date) + days);
}

export function daysBetween(from: LocalDate, to: LocalDate): number {
  return toEpochDay(to) - toEpochDay(from);
}

export function compareLocalDates(a: LocalDate, b: LocalDate): number {
  return toEpochDay(a) - toEpochDay(b);
}

/** ISO day of week: 1 = Monday ... 7 = Sunday. */
export function isoDayOfWeek(date: LocalDate): number {
  // 1970-01-01 was a Thursday (ISO 4).
  return ((((toEpochDay(date) + 3) % 7) + 7) % 7) + 1;
}

/** The Monday on or before the given date. */
export function startOfIsoWeek(date: LocalDate): LocalDate {
  return addDays(date, 1 - isoDayOfWeek(date));
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    // Throws RangeError for an unknown time zone, which is the behaviour we want.
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

/** Offset of `timeZone` from UTC at the given instant, in milliseconds (e.g. +8 h for Asia/Manila). */
export function timeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = formatterFor(timeZone).formatToParts(new Date(utcMs));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  const wholeSeconds = utcMs - (((utcMs % 1000) + 1000) % 1000);
  return asUtc - wholeSeconds;
}

/**
 * The instant at which the wall clock in `timeZone` shows `date` at `minuteOfDay`.
 * `minuteOfDay` may be 1440 (24:00), meaning midnight at the start of the next day.
 */
export function zonedToInstant(date: LocalDate, minuteOfDay: number, timeZone: string): Date {
  const localMs = Date.UTC(date.year, date.month - 1, date.day) + minuteOfDay * MINUTE_MS;
  const offsetBefore = timeZoneOffsetMs(localMs - DAY_MS, timeZone);
  const offsetAfter = timeZoneOffsetMs(localMs + DAY_MS, timeZone);

  const candidates = [localMs - offsetBefore, localMs - offsetAfter].filter(
    (utcMs) => localMs - timeZoneOffsetMs(utcMs, timeZone) === utcMs,
  );
  if (candidates.length > 0) return new Date(Math.min(...candidates));

  // Wall time skipped by a DST gap: shift forward by the gap.
  return new Date(localMs - offsetBefore);
}

/** The wall-clock date and minute of day in `timeZone` for an instant. */
export function instantToZoned(
  instant: Date,
  timeZone: string,
): { date: LocalDate; minuteOfDay: number } {
  const localMs = instant.getTime() + timeZoneOffsetMs(instant.getTime(), timeZone);
  const epochDay = Math.floor(localMs / DAY_MS);
  return {
    date: fromEpochDay(epochDay),
    minuteOfDay: Math.floor((localMs - epochDay * DAY_MS) / MINUTE_MS),
  };
}

/** Whole minutes from `from` to `to` (rounded down). */
export function minutesBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / MINUTE_MS);
}
