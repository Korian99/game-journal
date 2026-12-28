import { dateOrder, dayStamp } from "@/lib/dates";
import { normalizedTitle } from "@/lib/journal/duplicates";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { periodOrder } from "@/lib/journal/view-config";

/** How many games are shown on each side of the score. */
export const similarEachSide = 3;

export type ReviewedEntry = JournalEntry & { rating: number };
export type SimilarReviews = {
  /** The closest higher scores, from high to low. */
  higher: ReviewedEntry[];
  /** Every game with this score, the most recent first. */
  same: ReviewedEntry[];
  /** The closest lower scores, from high to low. */
  lower: ReviewedEntry[];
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

/** Your reviewed games with a score close to this one. The latest wins a tie. */
export function similarReviews(
  records: JournalEntry[],
  rating: number,
  /** The title of the game being compared, when it is one of yours. */
  except?: string,
): SimilarReviews {
  const skipped = except === undefined ? null : normalizedTitle(except);
  const games = new Set<string>();
  const reviewed = records
    .filter(isReviewed)
    .sort((a, b) => {
      const [first, second] = [playedOrder(a), playedOrder(b)];
      return first === second ? a.title.localeCompare(b.title, "es") : second > first ? 1 : -1;
    })
    // A game played twice counts once, with its latest score.
    .filter(({ title }) => {
      const key = normalizedTitle(title);
      if (key === skipped || games.has(key)) return false;
      games.add(key);
      return true;
    });
  // Sorting is stable, so each score keeps the most recent games first.
  const closest = (side: ReviewedEntry[]) =>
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
