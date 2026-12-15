import { it, expect } from "vitest";
import { emptyRecord } from "../src/lib/types";
import { estimateHours, statistics, topRated } from "../src/features/statistics/statistics";
it("accepts clear triples or story-only numbers, skipping ambiguous estimates", () => {
  expect(estimateHours("10 - 15 - 30", "extras")).toBe(15);
  expect(estimateHours("10,5 / 20 / 35 h", "completionist")).toBe(35);
  expect(estimateHours("12", "story")).toBe(12);
  for (const text of ["10 - 20", "10 a 20", "10?", "30 - 20 - 10"])
    expect(estimateHours(text, "story")).toBeNull();
  expect(estimateHours("12", "extras")).toBeNull();
});
it("uses Biblioteca cohorts, distinguishes unique games and never duplicates device hours", () => {
  const game = "game",
    base = {
      ...emptyRecord,
      gameId: game,
      status: "completed" as const,
      started: "2025-12-15",
      finished: "2026-01-10",
      hours: 10,
      device: "PC; Switch",
      estimated: "8 - 10 - 15",
      rating: 80,
    };
  const data = statistics(
    [
      base,
      {
        ...base,
        id: "replay",
        started: "2026-02-01",
        finished: "",
        status: "paused",
        hours: 5,
        device: "PC",
        rating: null,
      },
      { ...base, id: "old", finished: "2025-12-20", hours: 100 },
    ],
    { year: "2026", target: "story" },
  );
  expect(data.total).toBe(2);
  expect(data.uniqueGames).toBe(1);
  expect(data.started).toBe(1);
  expect(data.finished).toBe(1);
  expect(data.completionRate).toBe(50);
  expect(data.hours).toBe(15);
  expect(data.ratingCount).toBe(1);
  expect(data.averageRating).toBe(80);
  expect(data.estimatedHours).toBe(16);
  expect(data.estimateCount).toBe(2);
  expect(data.consoles.reduce((sum, item) => sum + item.hours, 0)).toBe(15);
  expect(
    data.consoles.find((item) => item.name === "Varias consolas")?.hours,
  ).toBe(10);
});
it("counts finished games by month of the chosen year and reviews by score band", () => {
  const played = { ...emptyRecord, status: "completed" as const };
  const records = [
    { ...played, finished: "2026-01-10", rating: 59.5 },
    { ...played, finished: "31/01/2026", rating: 60 },
    { ...played, finished: "2026-12-31", rating: 100 },
    { ...played, started: "2026-02-01", finished: "2025-12-20", rating: 89.9 },
    { ...played, period: "2026", finished: "", rating: null },
    { ...emptyRecord, status: "wishlist" as const, finished: "2026-03-01", rating: 90 },
  ];
  const data = statistics(records, { year: "2026", target: "story" });
  expect(data.finishedByMonth).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  expect(data.finishedByMonth.reduce((sum, count) => sum + count, 0)).toBe(data.finished);
  expect(statistics(records, { year: "", target: "story" }).ratingBands).toEqual([
    { label: "Menos de 60", count: 1 },
    { label: "60–69", count: 1 },
    { label: "70–79", count: 0 },
    { label: "80–89", count: 1 },
    { label: "90–100", count: 1 },
  ]);
});
it("lists the three best reviews once per game", () => {
  const review = (gameId: string, rating: number | null) => ({ ...emptyRecord, gameId, rating });
  const best = topRated([
    review("a", 70),
    review("b", 95),
    review("b", 90),
    review("c", null),
    review("d", 88),
    review("e", 60),
  ]);
  expect(best.map(({ gameId, rating }) => [gameId, rating])).toEqual([["b", 95], ["d", 88], ["a", 70]]);
});
