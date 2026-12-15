import { describe, expect, it } from "vitest";
import { storeEntryStatus } from "../src/lib/journal/entry-status";
import { emptyRecord } from "../src/lib/types";

const now = new Date("2026-12-15T12:00:00Z");
const status = (release?: string, upcomingQuote = false) =>
  storeEntryStatus({ ...emptyRecord, release }, now, upcomingQuote);

describe("list for a game picked in the store search", () => {
  it.each([
    ["no date", undefined, "upcoming"],
    ["an unknown date", "unknown", "upcoming"],
    ["tomorrow", "2026-12-16", "upcoming"],
    ["today", "2026-12-15", "wishlist"],
    ["a past date", "2011-04-18", "wishlist"],
    ["next year", "2027", "upcoming"],
    ["this year", "2026", "wishlist"],
  ])("uses the right list for %s", (_name, release, expected) => {
    expect(status(release)).toBe(expected);
  });
  it("trusts the store when this year's game is marked as upcoming", () => {
    expect(status("2026", true)).toBe("upcoming");
  });
});
