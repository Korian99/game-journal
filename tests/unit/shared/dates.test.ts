import { expect, it } from "vitest";
import {
  argentinaDay,
  argentinaMonth,
  currentYear,
  dateOrder,
  formatDate,
  formatDateTime,
  spreadsheetDay,
} from "@/lib/dates";

it("changes the day, the month and the year at midnight in Argentina", () => {
  const before = new Date("2027-01-01T02:59:59Z");
  expect(argentinaDay(before)).toBe("2026-12-31");
  expect(argentinaMonth(before)).toEqual({ year: 2026, month: 12 });
  expect(currentYear(before)).toBe("2026");

  const after = new Date("2027-01-01T03:00:00Z");
  expect(argentinaDay(after)).toBe("2027-01-01");
  expect(argentinaMonth(after)).toEqual({ year: 2027, month: 1 });
  expect(currentYear(after)).toBe("2027");
});
it("reads the days that a spreadsheet stores as numbers", () => {
  expect(spreadsheetDay(45658)).toBe("2025-01-01");
  expect(spreadsheetDay(45716.75)).toBe("2025-02-28");
});
it("pads ISO calendar dates without shifting the day", () => {
  expect(formatDate("2026-02-01")).toBe("01/02/2026");
  expect(formatDate("2024-02-29")).toBe("29/02/2024");
});
it("normalizes existing day/month dates", () => {
  expect(formatDate("1/2/2026")).toBe("01/02/2026");
  expect(formatDate("9-10-2025")).toBe("09/10/2025");
});
it("preserves missing dates and historical text", () => {
  expect(formatDate("")).toBe("");
  expect(formatDate("No recuerdo")).toBe("No recuerdo");
  expect(formatDate("31/02/2026")).toBe("31/02/2026");
});
it("shows padded dates with Argentina time for timestamps", () => {
  expect(formatDateTime("2026-10-02T01:05:00Z")).toBe("01/10/2026, 22:05");
  expect(formatDateTime("2026-02-03T15:07:00Z")).toBe("03/02/2026, 12:07");
});
it("handles missing or invalid timestamps", () => {
  expect(formatDateTime("")).toBe("—");
  expect(formatDateTime("invalid")).toBe("—");
});
it("sorts ISO and Argentine day/month dates consistently", () => {
  expect(dateOrder("02/10/2026")).toBe(dateOrder("2026-10-02"));
  expect(dateOrder("18/10/2026")!).toBeGreaterThan(dateOrder("2026-10-02")!);
  expect(dateOrder("2025-11-25")!).toBeLessThan(dateOrder("02/10/2026")!);
});
it("keeps missing and invalid dates out of chronological ordering", () => {
  for (const value of ["", "?", "No", "31/02/2026", "2026-13-01"])
    expect(dateOrder(value)).toBeUndefined();
  expect(dateOrder("2024-02-29")).toBeDefined();
});
it.each([
  ["1/2/26", "01/02/2026"],
  ["31/12/99", "31/12/1999"],
  ["1/1/00", "01/01/2000"],
  ["31/12/49", "31/12/2049"],
  ["1/1/50", "01/01/1950"],
  ["29/2/24", "29/02/2024"],
  ["1/2/2026", "01/02/2026"],
  ["2026-02-01", "01/02/2026"],
])("normalizes %s as %s", (raw, expected) => {
  expect(formatDate(raw)).toBe(expected);
  expect(dateOrder(raw)).toBe(dateOrder(expected));
});
it.each([
  "31/02/26",
  "29/02/25",
  "01/13/26",
  "01/01/2",
  "01/01/202",
  "01/01/20266",
])("does not guess or roll over invalid date %s", (raw) => {
  expect(dateOrder(raw)).toBeUndefined();
  expect(formatDate(raw)).toBe(raw);
});
