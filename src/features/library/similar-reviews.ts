import { dateOrder, dayStamp } from "@/lib/dates";
import { normalizedTitle } from "@/lib/journal/duplicates";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { periodOrder } from "@/lib/journal/view-config";

/** How many games are shown on each side of the score. */
export const similarEachSide = 3;

export type ReviewedEntry = JournalEntry & { rating: number };
/** A scored game, from your journal or from a friend's. */
export type ScoredGame = Pick<ReviewedEntry, "title" | "rating" | "cover">;
export type SimilarReviews<Game> = {
  /** The closest higher scores, from high to low. */
  higher: Game[];
  /** Every game with this score, in the order received. */
  same: Game[];
  /** The closest lower scores, from high to low. */
  lower: Game[];
};

/** When it was played, as precisely as the journal knows. */
function playedOrder(entry: JournalEntry) {
  const year = periodOrder(entry.period);
  return (
    dateOrder(entry.finished) ??
    dateOrder(entry.started) ??
    (year === undefined ? undefined : dayStamp(year, 1, 1)) ??
    -Infinity
  );
}

const isReviewed = (entry: JournalEntry): entry is ReviewedEntry => entry.rating !== null;

/** Your reviewed games, the most recently played first. */
export function reviewedGames(records: JournalEntry[]) {
  return records.filter(isReviewed).sort((a, b) => {
    const [first, second] = [playedOrder(a), playedOrder(b)];
    return first === second ? a.title.localeCompare(b.title, "es") : second > first ? 1 : -1;
  });
}

/** The games to compare with one: each once, without the game itself. */
function comparableGames<Game extends ScoredGame>(games: Game[], except: string) {
  const seen = new Set([normalizedTitle(except)]);
  // A game played twice counts once, with its latest score.
  return games.filter(({ title }) => {
    const key = normalizedTitle(title);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The games on each whole score, in the order received. An 86.5 goes with the 87. */
export function gamesByScore<Game extends ScoredGame>(games: Game[], except: string) {
  const scores = new Map<number, Game[]>();
  for (const game of comparableGames(games, except)) {
    const score = Math.round(game.rating);
    scores.set(score, [...(scores.get(score) ?? []), game]);
  }
  return scores;
}

/** The games with a score close to this one. The first received wins a tie. */
export function similarReviews<Game extends ScoredGame>(
  games: Game[],
  rating: number,
  /** The title of the game being compared. */
  except: string,
): SimilarReviews<Game> {
  const reviewed = comparableGames(games, except);
  // Sorting is stable, so games with the same score keep their order.
  const closest = (side: Game[]) =>
    side
      .sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating))
      .slice(0, similarEachSide)
      .sort((a, b) => b.rating - a.rating);
  return {
    higher: closest(reviewed.filter((entry) => entry.rating > rating)),
    same: reviewed.filter((entry) => entry.rating === rating),
    lower: closest(reviewed.filter((entry) => entry.rating < rating)),
  };
}

/** A score as it is typed, or nothing while it isn't one yet. */
export function typedRating(value: string) {
  const text = value.trim().replace(",", ".");
  const rating = Number(text);
  return text && Number.isFinite(rating) && rating >= 0 && rating <= 100 ? rating : null;
}
