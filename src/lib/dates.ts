// The rules about calendar days. A day changes at midnight in Argentina, wherever
// the person or the server is. The only exceptions are play sessions and the days
// of Amigos, which use the time zone of the browser.
//
// scripts/sync-worker-domain.mjs copies this file to the Edge Functions, so it
// cannot import anything.

const argentina = "America/Buenos_Aires";
const calendar = new Intl.DateTimeFormat("en", {
  timeZone: argentina,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const clock = new Intl.DateTimeFormat("es-AR", {
  timeZone: argentina,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export const shortMonths = [
  "ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic",
];

/** The day of an instant in Argentina, as YYYY-MM-DD. */
export function argentinaDay(instant = new Date()): string {
  const parts = calendar.formatToParts(instant);
  return ["year", "month", "day"]
    .map((type) => parts.find((part) => part.type === type)!.value)
    .join("-");
}

export function argentinaMonth(instant = new Date()): { year: number; month: number } {
  const [year, month] = argentinaDay(instant).split("-").map(Number);
  return { year, month };
}

export function currentYear(now = new Date()): string {
  return argentinaDay(now).slice(0, 4);
}

/** The start of a day in UTC, or nothing when the calendar has no such day. */
export function dayStamp(year: number, month: number, day: number): number | undefined {
  const stamp = Date.UTC(year, month - 1, day);
  const date = new Date(stamp);
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? stamp
    : undefined;
}

/** A written day (YYYY-MM-DD, DD/MM/YYYY or DD/MM/YY) as a number that sorts. */
export function dateOrder(value: string): number | undefined {
  const text = value.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:T.*)?$/.exec(text);
  const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(text);
  if (!iso && !local) return undefined;
  const rawYear = iso ? iso[1] : local![3];
  const shortYear = Number(rawYear);
  // A fixed century window keeps historical dates stable across calendar years.
  const year =
    !iso && rawYear.length === 2
      ? (shortYear < 50 ? 2000 : 1900) + shortYear
      : shortYear;
  return dayStamp(
    year,
    Number(iso ? iso[2] : local![2]),
    Number(iso ? iso[3] : local![1]),
  );
}

/** A written day as DD/MM/YYYY. Text that is not a day stays as it is. */
export function formatDate(value: string): string {
  const text = value.trim();
  const stamp = dateOrder(text);
  return stamp === undefined ? text : toLocal(new Date(stamp).toISOString());
}

/** An instant as DD/MM/YYYY, HH:MM in Argentina. */
export function formatDateTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  const parts = clock.formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)!.value;
  return `${toLocal(argentinaDay(date))}, ${part("hour")}:${part("minute")}`;
}

/** The day that a spreadsheet stores as a count of days, as YYYY-MM-DD. */
export function spreadsheetDay(serial: number): string {
  return new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

function toLocal(isoDay: string) {
  return isoDay.slice(0, 10).split("-").reverse().join("/");
}
