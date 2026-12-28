import { argentinaDay, dayStamp, spreadsheetDay } from "./dates.ts";
import type { JournalRecord } from "./types.ts";

export const releaseSeasons = [
  { value: "spring", label: "Primavera" },
  { value: "summer", label: "Verano" },
  { value: "autumn", label: "Otoño" },
  { value: "winter", label: "Invierno" },
] as const;
export const releaseQuarters = ["q1", "q2", "q3", "q4"] as const;
export const unknownReleaseDate = "unknown";
export type ReleaseInfo =
  | { kind: "date"; year: number; value: string }
  | { kind: "season"; year: number; value: string; season: string }
  | { kind: "quarter"; year: number; value: string; quarter: string }
  | { kind: "year"; year: number; value: string }
  | { kind: "unknown-date"; value: typeof unknownReleaseDate }
  | { kind: "unknown" };
type ReleasedRecord = Pick<
  JournalRecord,
  "year" | "release" | "sourceSnapshot"
>;

export function parseRelease(value: string): ReleaseInfo {
  const text = value.trim();
  if (text === unknownReleaseDate) return { kind: "unknown-date", value: text };
  const match =
    /^(\d{4})(?:-(\d{2})-(\d{2})|-(spring|summer|autumn|winter)|-(q[1-4]))?$/.exec(text);
  if (!match) return { kind: "unknown" };
  const year = Number(match[1]);
  if (year < 1950 || year > 2200) return { kind: "unknown" };
  if (match[4]) return { kind: "season", year, value: text, season: match[4] };
  if (match[5]) return { kind: "quarter", year, value: text, quarter: match[5] };
  if (!match[2]) return { kind: "year", year, value: text };
  const month = Number(match[2]),
    day = Number(match[3]);
  return dayStamp(year, month, day) === undefined
    ? { kind: "unknown" }
    : { kind: "date", year, value: text };
}
export function recordRelease(record: ReleasedRecord): ReleaseInfo {
  if (typeof record.release === "string") return parseRelease(record.release);
  const raw = record.sourceSnapshot?.raw;
  if (
    raw &&
    typeof raw === "object" &&
    "cells" in raw &&
    Array.isArray(raw.cells)
  ) {
    const cell = raw.cells.find(
      (cell: unknown) =>
        cell &&
        typeof cell === "object" &&
        "header" in cell &&
        String(cell.header).trim().toLowerCase() === "fecha de salida",
    );
    const value: unknown = cell?.value;
    let imported = "";
    if (typeof value === "number" && Number.isInteger(value)) {
      if (value >= 1950 && value <= 2200) imported = String(value);
      else if (value >= 18264 && value <= 109939)
        imported = spreadsheetDay(value);
    } else if (typeof value === "string") {
      const text = value.trim();
      const period =
        /^en (\d{4})(?: \((primavera|verano|otoño|invierno)\))?$/i.exec(text);
      const seasons: Record<string, string> = {
        primavera: "spring",
        verano: "summer",
        otoño: "autumn",
        invierno: "winter",
      };
      imported = period
        ? period[1] + (period[2] ? "-" + seasons[period[2].toLowerCase()] : "")
        : text;
    }
    const release = parseRelease(imported);
    if ("year" in release) return release;
  }
  return parseRelease(String(record.year ?? ""));
}
export function releaseOrder(record: ReleasedRecord): number | undefined {
  const release = recordRelease(record);
  // Separate precision groups: exact dates, then seasons and quarters, then years.
  if (release.kind === "date") return Number(release.value.replaceAll("-", ""));
  if (release.kind === "season")
    return (
      100_000_000 +
      release.year * 10 +
      releaseSeasons.findIndex((s) => s.value === release.season)
    );
  if (release.kind === "quarter")
    return (
      100_000_000 +
      release.year * 10 +
      releaseQuarters.findIndex((quarter) => quarter === release.quarter)
    );
  if (release.kind === "year") return 200_000_000 + release.year;
  return undefined;
}
export function releaseLabel(record: ReleasedRecord): string {
  const release = recordRelease(record);
  if (release.kind === "date") {
    const [year, month, day] = release.value.split("-");
    return [day, month, year].join("/");
  }
  if (release.kind === "season")
    return (
      releaseSeasons.find((s) => s.value === release.season)!.label +
      " " +
      release.year
    );
  if (release.kind === "quarter")
    return release.quarter.toUpperCase() + " " + release.year;
  if (release.kind === "year") return String(release.year);
  return release.kind === "unknown-date" ? "Fecha desconocida" : "Sin fecha";
}

export function compareReleases(
  a: ReleasedRecord,
  b: ReleasedRecord,
  descending = false,
): number {
  const first = releaseOrder(a),
    second = releaseOrder(b);
  const group = (order: number | undefined) =>
    order === undefined ? 3 : Math.floor(order / 100_000_000);
  const difference = group(first) - group(second);
  // TanStack reverses the result for descending sorts; keep precision groups fixed.
  return difference
    ? difference * (descending ? -1 : 1)
    : (first ?? 0) - (second ?? 0);
}

export function releaseHasArrived(
  record: ReleasedRecord,
  now = new Date(),
): boolean {
  const release = recordRelease(record);
  if (release.kind !== "date") return false;
  return release.value <= argentinaDay(now);
}
