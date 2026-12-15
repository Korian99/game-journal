import { expect, it } from "vitest";
import { emptyRecord } from "../src/lib/types";
import type { JournalEntry } from "../src/lib/journal/journal-types";
import {
  calculateYearRecap,
  longestMonthStreak,
  streakText,
} from "../src/features/statistics/year-recap";
import { yearRecapCovers } from "../src/features/statistics/year-recap-export";

const entry = (id: string, values: Partial<JournalEntry>): JournalEntry => ({
  ...emptyRecord,
  id,
  gameId: "game-" + id,
  title: id,
  status: "completed",
  ...values,
});

it("finds the longest run of months and keeps the first one on a tie", () => {
  expect(longestMonthStreak([1, 0, 2, 1, 1, 0, 0, 1, 0, 0, 0, 0])).toEqual({
    months: 3,
    from: 3,
    to: 5,
  });
  expect(longestMonthStreak([1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0])).toMatchObject({ from: 1 });
  expect(longestMonthStreak([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1])).toMatchObject({ from: 11, to: 12 });
  expect(longestMonthStreak(Array(12).fill(0))).toBeNull();
});

it("describes the streak in singular, plural and empty form", () => {
  expect(streakText({ months: 1, from: 5, to: 5 })).toBe(
    "Racha más larga: 1 mes con juegos terminados (mayo)",
  );
  expect(streakText({ months: 2, from: 5, to: 6 })).toBe(
    "Racha más larga: 2 meses seguidos terminando juegos (mayo a junio)",
  );
  expect(streakText(null)).toBe("Sin meses con juegos terminados");
});

it("summarizes only the selected year and counts months from completed games", () => {
  const recap = calculateYearRecap(
    [
      entry("a", { finished: "2026-01-05", hours: 10, rating: 70, device: "PC" }),
      entry("b", { finished: "2026-02-05", hours: 5, rating: 90, device: "PC" }),
      entry("c", { finished: "2026-03-05", status: "abandoned", hours: 2, device: "Steam Deck" }),
      entry("d", { finished: "2025-12-31", hours: 99, rating: 100, device: "PC" }),
    ],
    2026,
  );
  expect(recap.topGames.map((game) => game.id)).toEqual(["b", "a"]);
  expect(recap.hours).toBe(17);
  expect(recap.platforms).toEqual([
    { name: "PC", count: 2 },
    { name: "Steam Deck", count: 1 },
  ]);
  expect(recap.finishedByMonth.slice(0, 4)).toEqual([1, 1, 0, 0]);
  expect(recap.streak).toEqual({ months: 2, from: 1, to: 2 });
});

it("puts the chosen game first without repeating it", () => {
  const [a, b, c, d] = ["a", "b", "c", "d"].map((id) => entry(id, {}));
  expect(yearRecapCovers([a, b, c])).toEqual([a, b, c]);
  expect(yearRecapCovers([a, b, c], b)).toEqual([b, a, c]);
  expect(yearRecapCovers([a, b, c], d)).toEqual([d, a, b]);
});
