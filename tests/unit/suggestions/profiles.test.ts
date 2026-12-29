import { expect, it } from "vitest";
import {
  alternateLengths,
  gameLength,
  playedLengths,
  shuffled,
  type GameLength,
} from "@/features/suggestions/profiles";
import type { GameSuggestion } from "@/features/suggestions/suggestions";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { emptyRecord } from "@/lib/types";
const record = (id: string, patch: Partial<JournalEntry> = {}): JournalEntry => ({
  ...emptyRecord,
  id,
  gameId: id,
  title: id,
  ...patch,
});
const item = (id: string, estimatedHours: number | null): GameSuggestion => ({
  entry: record(id),
  platforms: [],
  estimatedHours,
  releaseUncertain: false,
});
const played = (...lengths: GameLength[]) =>
  lengths.map((length, index) => ({ id: String(index), title: "", length }));
const ids = (items: GameSuggestion[]) => items.map(({ entry }) => entry.id);

it("splits lengths below 10, from 10 to 25 and above 25 hours", () => {
  expect([0, 9.9, 10, 25, 25.5, null].map(gameLength)).toEqual([
    "short",
    "short",
    "medium",
    "medium",
    "long",
    null,
  ]);
});
it("reads the latest games first, starting with the one being played", () => {
  const rows = [
    record("old", { status: "completed", finished: "01/02/2026", estimated: "8" }),
    record("no-estimate", {
      status: "completed",
      finished: "24/12/2026",
      hours: 16.5,
    }),
    record("playing", {
      status: "playing",
      started: "21/12/2026",
      estimated: "30 - 40 - 50",
    }),
    record("no-length", { status: "completed", finished: "25/12/2026" }),
    record("no-date", { status: "completed", estimated: "8" }),
    record("abandoned", { status: "abandoned", started: "26/12/2026", estimated: "8" }),
  ];
  expect(playedLengths(rows, "story")).toEqual([
    { id: "playing", title: "playing", length: "long" },
    { id: "no-estimate", title: "no-estimate", length: "medium" },
    { id: "old", title: "old", length: "short" },
  ]);
});
it("picks the length that has gone longest without being played", () => {
  const items = [item("m1", 12), item("l1", 40), item("s1", 5), item("m2", 20), item("l2", 30)];
  const result = alternateLengths(items, played("medium", "medium", "long", "short"));
  expect(result.due).toBe("short");
  // Without more short games, the other two keep alternating.
  expect(ids(result.queue)).toEqual(["s1", "l1", "m1", "l2", "m2"]);
});
it("skips a length without games but still says it was due", () => {
  const result = alternateLengths(
    [item("m1", 12), item("l1", 40), item("unknown", null)],
    played("long", "medium"),
  );
  expect(result.due).toBe("short");
  expect(ids(result.queue)).toEqual(["m1", "l1"]);
});
it("starts with a short game when nothing was played", () => {
  const result = alternateLengths([item("m", 12), item("l", 40), item("s", 5)], []);
  expect(ids(result.queue)).toEqual(["s", "l", "m"]);
});
it("shuffles the same way for the same seed", () => {
  const items = Array.from({ length: 12 }, (_, index) => item(String(index), 5));
  const first = ids(shuffled(items, "2026-12-29"));
  expect(ids(shuffled(items, "2026-12-29"))).toEqual(first);
  expect(ids(shuffled(items, "2026-12-30"))).not.toEqual(first);
  expect([...first].sort()).toEqual(ids(items).sort());
});
