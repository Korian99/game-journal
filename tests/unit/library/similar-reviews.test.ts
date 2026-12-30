import { describe, expect, it } from "vitest";
import { gamesByScore, reviewedGames, similarReviews, typedRating } from "@/features/library/similar-reviews";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { emptyRecord } from "@/lib/types";

const game = (title: string, rating: number | null, finished = "", more: Partial<JournalEntry> = {}): JournalEntry => ({
  ...emptyRecord, id: title + finished, title, rating, finished, status: "completed", ...more,
});
const names = (records: JournalEntry[], rating: number, except = "") => {
  const { higher, same, lower } = similarReviews(reviewedGames(records), rating, except);
  return [higher, same, lower].map((group) => group.map(({ title }) => title));
};

describe("similarReviews", () => {
  it("takes the 3 closest on each side and every game with the score, from high to low", () => {
    const records = [97, 95, 93, 92, 91, 91, 91, 91, 90, 88, 85, 70].map((rating, index) => game(`${rating}-${index}`, rating));
    expect(names(records, 91)).toEqual([
      ["95-1", "93-2", "92-3"],
      ["91-4", "91-5", "91-6", "91-7"],
      ["90-8", "88-9", "85-10"],
    ]);
  });
  it("prefers the most recent games when scores tie", () => {
    const records = [
      game("Sin fecha", 90),
      game("Viejo", 90, "01/02/2020"),
      game("Nuevo", 90, "03/12/2026"),
      game("Solo año", 90, "", { period: "Verano 2024" }),
      game("Empezado", 90, "", { started: "05/05/2025" }),
    ];
    expect(names(records, 91)[2]).toEqual(["Nuevo", "Empezado", "Solo año"]);
  });
  it("leaves out unscored games and the game being compared", () => {
    const records = [game("Hades II", 91), game("Celeste", 91), game("Sin puntaje", null)];
    expect(names(records, 91, "HADES II")).toEqual([[], ["Celeste"], []]);
  });
  it("counts a replayed game once, with its latest score", () => {
    const records = [game("Celeste", 85, "01/01/2020"), game("Celeste", 92, "01/01/2026")];
    expect(names(records, 90)).toEqual([["Celeste"], [], []]);
  });
  it("does not reorder the records it receives", () => {
    const records = [game("A", 80), game("B", 95, "01/01/2026")];
    similarReviews(reviewedGames(records), 90, "");
    expect(records.map(({ title }) => title)).toEqual(["A", "B"]);
  });
});

it("piles each game once on its whole score, without the game being scored", () => {
  const records = [game("Celeste", 85, "01/01/2020"), game("Celeste", 92, "01/01/2026"), game("Tunic", 91.5), game("Hades II", 92), game("Sin puntaje", null)];
  const piles = [...gamesByScore(reviewedGames(records), "Hades II")].map(([score, games]) => [score, games.map(({ title }) => title)]);
  expect(piles).toEqual([[92, ["Celeste", "Tunic"]]]);
});

it("reads a score while it is typed", () => {
  expect(["", " ", "9", "91", "87,5", "101", "-1", "x"].map(typedRating)).toEqual([null, null, 9, 91, 87.5, null, null, null]);
});
